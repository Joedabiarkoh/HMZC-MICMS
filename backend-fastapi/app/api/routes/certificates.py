from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, or_, update
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_permission
from app.models.finance_document import Invoice, Quotation
from app.models.job import Job
from app.core.audit import record_audit
from app.core.database import get_database
from app.core.imo_validation import is_valid_imo_checksum
from app.core.vessels import VesselRecord, cluster_vessels, clusters_matching, norm_imo, norm_name
from app.core.permissions import CERT_DELETE, CERT_EDIT, CERT_VIEW, CERT_VIEW_ALL, get_user_permissions
from app.core.photo_storage import collect_photo_filenames, delete_photo_files, externalize_photos, filter_deletable
from app.core.rate_limit import check_rate_limit
from app.models.certificate import Certificate
from app.models.user import User
from app.schemas.certificate import CertificateCreate, CertificateResponse, CertificateVerifyResult, VesselLookupResult, VesselMatch, VesselSummary

# Answers the "who issued which certificate at what time" request
# directly: every save is tied to the authenticated user via
# issued_by_id (a real foreign key — see models/certificate.py), and
# created_at/updated_at are set by the database, not the client.
router = APIRouter(tags=["certificates"])


@router.post("", response_model=CertificateResponse, status_code=status.HTTP_200_OK)
def save_certificate(
    cert_in: CertificateCreate,
    request: Request,
    db: Session = Depends(get_database),
    current_user: User = Depends(require_permission(CERT_EDIT)),
):
    """
    Upsert by cert_no — matches the frontend's existing "Save Draft" /
    "Finalize & Save" flow, which reuses the same cert_no across edits
    of the same certificate (see useInspections.ts's saveCurrent).
    issued_by is set once, on first save, and never overwritten by a
    later edit — the record of who originally issued it shouldn't
    change just because someone (an admin) opens and re-saves it.
    """
    # Strips embedded base64 photos/signatures out to files on disk and
    # replaces them with URLs before anything touches the database — see
    # core/photo_storage.py for why. Applied here, once, ahead of both
    # the update and create branches below, rather than duplicated in each.
    externalized_payload = externalize_photos(cert_in.payload, cert_in.cert_no)

    existing = db.query(Certificate).filter(Certificate.cert_no == cert_in.cert_no).first()

    if existing:
        # Optimistic concurrency: if the client says which version it
        # last read (anything other than None) and that no longer
        # matches, someone else has saved a newer edit in between —
        # reject rather than silently overwrite it. A client saving for
        # the first time after loading (version=None) skips the check,
        # same as a certificate that predates this field existing.
        if cert_in.version is not None and cert_in.version != existing.version:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"This certificate was updated by someone else since you opened it "
                    f"(server has version {existing.version}, you have {cert_in.version}). "
                    f"Reload it and re-apply your changes."
                ),
            )
        # Requested directly: a finalized certificate can still be edited
        # later (correcting a mistake found after issue, say), but only by
        # the person who originally created it or an administrator —
        # anyone else with certificates.edit gets 403 here, and the
        # frontend keeps them on the same view-only preview it already
        # shows for someone with no edit permission at all (see
        # InspectionWorkspace.tsx's isLockedToCreator). Matches Finance's
        # own _can_edit rule (api/routes/finance.py) for the same reason:
        # an admin needs to be able to fix any record, not just their own.
        # Checked against the record's CURRENT status (before this save
        # applies), not the incoming one, since a currently-final
        # certificate is what needs protecting — an edit that also
        # happens to change status has already gotten this far
        # illegitimately if it didn't pass this check. cert_no itself was
        # never at risk of changing regardless (this is an upsert keyed
        # on cert_no, and the frontend always sends the certificate's own
        # unchanged number).
        if existing.status == "final" and current_user.role != "admin" and existing.issued_by_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This certificate has already been finalized. Only the person who originally issued it, or an administrator, can edit it further.",
            )
        # A photo removed in this edit (the technician deleted it before
        # re-saving) leaves an orphaned file behind unless it's cleaned up
        # here — the new payload no longer references it here, but a
        # signature file in particular can still be needed elsewhere (the
        # signer's own saved default, or another certificate that copied
        # the same URL in at save time) — see filter_deletable's own
        # comment; a real production bug already broke 4 certificates by
        # deleting files this same "no longer referenced HERE" logic
        # assumed nothing else could possibly want.
        old_files = set(collect_photo_filenames(existing.payload))
        new_files = set(collect_photo_filenames(externalized_payload))
        removed_files = old_files - new_files

        # The version check above only guards against a STALE read (the
        # client's declared version doesn't match what we just read) — it
        # does nothing for two requests racing each other in the gap
        # between that read and this write, since `existing.version += 1`
        # was a plain Python attribute mutation applied to whichever row
        # object each request happened to hold, with no re-check at commit
        # time. Two saves issued moments apart could both read version 5,
        # both pass the check above, and both commit — the second
        # silently discarding the first's entire payload with no error to
        # either party. Doing the increment as a conditional UPDATE keyed
        # on the version this request actually read closes that gap: it's
        # re-evaluated by the database at write time, so only the first of
        # two racing saves can ever match and apply.
        result = db.execute(
            update(Certificate)
            .where(Certificate.cert_no == cert_in.cert_no, Certificate.version == existing.version)
            .values(
                equipment_type=cert_in.equipment_type,
                vessel_name=cert_in.vessel_name,
                imo_no=cert_in.imo_no,
                status=cert_in.status,
                date_of_servicing=cert_in.date_of_servicing,
                job_no=cert_in.job_no,
                payload=externalized_payload,
                version=Certificate.version + 1,
            )
        )
        if result.rowcount == 0:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This certificate was updated by someone else at the same moment you saved. Reload it and re-apply your changes.",
            )
        db.commit()
        db.refresh(existing)
        if removed_files:
            deletable = filter_deletable(db, removed_files)
            if deletable:
                delete_photo_files(deletable)
        record_audit(db, request, "certificate.save", user_id=current_user.id, resource_type="certificate", resource_id=existing.cert_no, detail=f"status={existing.status}, version={existing.version}")
        return existing

    cert = Certificate(
        cert_no=cert_in.cert_no,
        equipment_type=cert_in.equipment_type,
        vessel_name=cert_in.vessel_name,
        imo_no=cert_in.imo_no,
        status=cert_in.status,
        date_of_servicing=cert_in.date_of_servicing,
        job_no=cert_in.job_no,
        payload=externalized_payload,
        issued_by_id=current_user.id,
    )
    db.add(cert)
    db.commit()
    db.refresh(cert)
    record_audit(db, request, "certificate.save", user_id=current_user.id, resource_type="certificate", resource_id=cert.cert_no, detail=f"created, status={cert.status}")
    return cert


@router.get("", response_model=List[CertificateResponse])
def list_certificates(
    db: Session = Depends(get_database),
    current_user: User = Depends(require_permission(CERT_VIEW)),
):
    # Requested directly: "each person only sees what certificate he has
    # issued, except the main admin who can see all." Technical staff
    # (who issue certificates) get certificates.view only by default —
    # filtered to their own issued_by_id below. Sales, Administration,
    # and Service Coordination additionally get certificates.view_all
    # (see core/permissions.py's ROLE_DEFAULT_PERMISSIONS) — their
    # reason for existing in this permission model is company-wide
    # visibility (downloading certificates for clients, tracking fleet
    # status), not their own issuance, since they don't issue any.
    # Admin has view_all via ALL_PERMISSIONS regardless of role.
    query = db.query(Certificate).options(joinedload(Certificate.issued_by))
    if CERT_VIEW_ALL not in get_user_permissions(current_user):
        query = query.filter(Certificate.issued_by_id == current_user.id)
    return query.order_by(Certificate.created_at.desc()).all()


# Not in the original request — added alongside the view filtering
# above out of necessity, not as a separate feature. Certificate numbers
# are generated client-side by counting how many certificates of that
# type already exist today (see generateCertNo in
# frontend/.../inspectionHelpers.ts); once list_certificates started
# filtering non-view_all accounts down to their own certificates, that
# client-side count would only reflect their own issuance for the day,
# not the company's — meaning two different technicians creating a
# certificate on the same day would both compute the same "next" number
# and collide. This returns just the bare cert_no strings (no vessel
# names, no photos, no other certificate content) for every certificate
# regardless of who issued it, specifically so numbering integrity
# doesn't depend on view permissions. Available to CERT_EDIT (only
# people who create certificates need it), not CERT_VIEW, so it doesn't
# become a second, unfiltered way to enumerate everyone's work.
@router.get("/numbers", response_model=List[str])
def list_certificate_numbers(
    db: Session = Depends(get_database),
    _user: User = Depends(require_permission(CERT_EDIT)),
):
    return [row[0] for row in db.query(Certificate.cert_no).all()]


# Requested directly: a vessel search — type a name or IMO, see matching
# vessels, then from there either start a new inspection for one or view
# everything already done for it. Different from vessel_lookup below,
# which needs an exact name/IMO already in hand (it's called from inside
# an in-progress certificate's Statement form); this is the entry point
# *before* that — one row per distinct vessel, grouped from this
# project's own certificate history since there's no separate Vessels
# table (see the root README: Vessels is named in the architecture
# diagram but was never modelled as its own entity — every certificate
# already carries its own vessel_name/imo_no, which is grouped here
# rather than duplicating that data into a new table). Respects the same
# "each person sees only what they've issued, admin/support roles see
# everything" scoping as list_certificates above.
@router.get("/vessels", response_model=List[VesselSummary])
def list_vessels(
    q: Optional[str] = None,
    db: Session = Depends(get_database),
    current_user: User = Depends(require_permission(CERT_VIEW)),
):
    query = db.query(Certificate).filter(
        or_(Certificate.vessel_name.isnot(None), Certificate.imo_no.isnot(None))
    )
    if CERT_VIEW_ALL not in get_user_permissions(current_user):
        query = query.filter(Certificate.issued_by_id == current_user.id)
    q = (q or "").strip().lower()

    # One row per vessel, not per distinct name/IMO spelling: records sharing an IMO,
    # or the same name ignoring case/spacing/MV prefix, are one vessel (core/vessels.py).
    # A name-only record and an IMO-only record for the same ship therefore merge, and
    # the row shows the most recent name and IMO on file.
    clusters = cluster_vessels(VesselRecord(c.vessel_name, c.imo_no, c.created_at, c) for c in query.all())
    if q:
        clusters = [
            c for c in clusters
            if any(q in (r.name or "").lower() or q in (r.imo or "").lower() for r in c.records)
        ]

    vessels = []
    for cluster in clusters:
        group = sorted((r.item for r in cluster.records), key=lambda c: c.created_at, reverse=True)
        latest = group[0]
        vessels.append(VesselSummary(
            vessel_name=cluster.vessel_name,
            imo_no=cluster.imo_no,
            certificate_count=len(group),
            last_date_of_servicing=latest.date_of_servicing,
            last_updated=latest.updated_at or latest.created_at,
            last_status=latest.status,
            last_equipment_type=latest.equipment_type,
        ))
    vessels.sort(key=lambda v: (v.vessel_name or "").lower())
    return vessels


# "Is this the same vessel?" — as someone types a vessel name or IMO (job, quotation,
# invoice, certificate), look for a vessel already on file under that IMO or that name
# (case/spacing/MV-prefix insensitive) across certificates, jobs, quotations and
# invoices, so the form can offer to reuse the earlier spelling and fill any detail
# that was left blank. Only names and IMOs are returned, so any signed-in user may ask.
@router.get("/vessels/match", response_model=List[VesselMatch])
def match_vessels(
    name: Optional[str] = None,
    imo: Optional[str] = None,
    db: Session = Depends(get_database),
    _user: User = Depends(get_current_user),
):
    if not norm_name(name) and not norm_imo(imo):
        return []
    records = []
    for model in (Certificate, Job, Quotation, Invoice):
        for vname, vimo, when in db.query(model.vessel_name, model.imo_no, func.max(model.created_at)).group_by(model.vessel_name, model.imo_no).all():
            records.append(VesselRecord(vname, vimo, when))
    return [
        VesselMatch(vessel_name=c.vessel_name, imo_no=c.imo_no, imo_conflict=c.conflicting_imos)
        for c in clusters_matching(cluster_vessels(records), name, imo)
    ]


# Requested directly: before starting an inspection, confirm the IMO and
# vessel name actually correspond, and see whether this vessel has been
# worked on before. Deliberately does NOT call MarineTraffic or Equasis —
# MarineTraffic's vessel API requires a paid subscription/API key this
# project doesn't have, and Equasis's own terms explicitly prohibit
# automated/API access ("No data can be harvested and reused in bulk
# without permission from Equasis. This includes webservices and
# API's."), so building a scraper against it would violate their terms
# rather than just being technically hard. What this endpoint actually
# does: validates the IMO's check-digit (core/imo_validation.py — proves
# the number is well-formed, not that a real ship holds it), and cross-
# checks OUR OWN certificate history — the one part of "confirm they
# correspond" this system can genuinely verify without an external
# service. History is returned unfiltered by certificates.view_all (like
# list_certificate_numbers above) — the operational question "has this
# vessel been inspected before, and by whom" needs a company-wide
# answer regardless of who's asking, but only summary fields (no photos,
# no full checklist payload) go out, so it can't be used to browse
# someone else's full certificate content.
@router.get("/vessel-lookup", response_model=VesselLookupResult)
def vessel_lookup(
    imo: Optional[str] = None,
    name: Optional[str] = None,
    db: Session = Depends(get_database),
    _user: User = Depends(require_permission(CERT_EDIT)),
):
    imo = (imo or "").strip()
    name = (name or "").strip()

    imo_checksum_valid = is_valid_imo_checksum(imo) if imo else None

    # Same vessel-matching as the Vessels list (core/vessels.py): case/spacing/MV-prefix
    # differences in the name, and records that only carry one of name/IMO, still count.
    all_certs = db.query(Certificate).filter(or_(Certificate.vessel_name.isnot(None), Certificate.imo_no.isnot(None))).all()
    clusters = cluster_vessels(VesselRecord(c.vessel_name, c.imo_no, c.created_at, c) for c in all_certs)
    matched = clusters_matching(clusters, name, imo)
    certs_by_imo = [r.item for c in matched for r in c.records if imo and norm_imo(r.imo) == norm_imo(imo)]
    certs_by_name = [r.item for c in matched for r in c.records if name and norm_name(r.name) == norm_name(name)]

    history_by_id = {r.item.id: r.item for c in matched for r in c.records}
    history = sorted(history_by_id.values(), key=lambda c: c.created_at, reverse=True)

    conflict = False
    conflict_detail = None
    if imo and name:
        other_names = {
            c.vessel_name for c in certs_by_imo
            if c.vessel_name and norm_name(c.vessel_name) != norm_name(name)
        }
        other_imos = {
            c.imo_no for c in certs_by_name
            if c.imo_no and norm_imo(c.imo_no) != norm_imo(imo)
        }
        if other_names:
            conflict = True
            conflict_detail = f"IMO {imo} was previously recorded under a different name: {', '.join(sorted(other_names))}."
        elif other_imos:
            conflict = True
            conflict_detail = f"\"{name}\" was previously recorded under a different IMO: {', '.join(sorted(other_imos))}."

    return VesselLookupResult(
        imo_provided=imo or None,
        name_provided=name or None,
        imo_checksum_valid=imo_checksum_valid,
        name_imo_conflict=conflict,
        conflict_detail=conflict_detail,
        history=history,
    )


# Requested directly: the QR code printed on every certificate page
# should stop confirming the certificate once it's been deleted. No
# permission/auth dependency on this route at all — deliberately public,
# since whoever scans a printed certificate's QR code (a port state
# inspector, a class surveyor, a client) has no HMZC login and shouldn't
# need one just to confirm a document they're holding is genuine. A
# missing/deleted cert_no returns valid: false rather than 404, so the
# frontend verification page can show a clear "not a valid certificate"
# message instead of a generic error page.
#
# Found during a security review: unlike /auth/login, /auth/register,
# and /auth/forgot-password (all rate-limited), this had no limit at
# all — cert_no follows a predictable CERT/HMZC/{TAG}/{YYYYMMDD}-{seq}
# format, so without one this endpoint could be enumerated to harvest
# vessel names, IMO numbers, and issuer names across every certificate
# ever issued, not just the one certificate whoever's asking actually
# holds. Same shared rate_limit.py limiter (10 requests/60s per IP) as
# every other public-facing route already uses.
@router.get("/verify/{cert_no:path}", response_model=CertificateVerifyResult)
def verify_certificate(cert_no: str, request: Request, db: Session = Depends(get_database)):
    check_rate_limit(request, "verify")
    cert = (
        db.query(Certificate)
        .options(joinedload(Certificate.issued_by))
        .filter(Certificate.cert_no == cert_no)
        .first()
    )
    if not cert:
        return CertificateVerifyResult(valid=False, cert_no=cert_no)

    return CertificateVerifyResult(
        valid=True,
        cert_no=cert.cert_no,
        equipment_type=cert.equipment_type,
        vessel_name=cert.vessel_name,
        imo_no=cert.imo_no,
        status=cert.status,
        date_of_servicing=cert.date_of_servicing,
        # Name only. This endpoint is public, so never fall back to the
        # issuer's email address (that would hand staff emails to anyone who
        # can guess a certificate number).
        issued_by_name=cert.issued_by.full_name if cert.issued_by else None,
        issued_at=cert.created_at,
    )


@router.delete("/{cert_no:path}", status_code=status.HTTP_204_NO_CONTENT)
def delete_certificate(
    cert_no: str,
    db: Session = Depends(get_database),
    _user: User = Depends(require_permission(CERT_DELETE)),
):
    # Was Depends(get_current_admin_user) — inconsistent with finance.py's
    # delete endpoints, which already checked FIN_DELETE rather than a
    # hardcoded admin role. certificates.delete is only granted to admin
    # by default (see core/permissions.py's ROLE_DEFAULT_PERMISSIONS), so
    # behavior for everyone is unchanged today — the difference is an
    # admin can now also grant CERT_DELETE to one specific trusted
    # person (e.g. a Technical lead) via extra_permissions, the same way
    # every other certificate/finance permission already works.
    cert = db.query(Certificate).filter(Certificate.cert_no == cert_no).first()
    if not cert:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Certificate not found")
    photo_files = collect_photo_filenames(cert.payload)
    db.delete(cert)
    db.commit()
    if photo_files:
        # filter_deletable checks the certificates table AFTER this
        # delete already committed, so this cert's own now-gone payload
        # can't falsely count as "still referenced" — only genuinely
        # other rows (or a user's saved_signature_url) protect a file
        # from deletion here.
        deletable = filter_deletable(db, photo_files)
        if deletable:
            delete_photo_files(deletable)
