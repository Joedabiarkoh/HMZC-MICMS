"""Recognising that two records describe the same vessel.

There is no vessels table: a vessel is just the name/IMO typed on a certificate, job,
quotation or invoice. Two records are treated as the same vessel when they share an
IMO number, or share a name once case, spacing, punctuation and a leading ship prefix
(MV, M/V, MT ...) are ignored. Records are chained, so a name-only record and an
IMO-only record join up through a third record carrying both.
"""
import re
from dataclasses import dataclass, field
from datetime import datetime
from typing import Iterable, Optional

_PREFIX = re.compile(r"^(m\s*[/.]\s*[vts]\.?|mv|mt|ss)(?=[\s./-])[\s./-]*", re.IGNORECASE)


def norm_imo(imo: Optional[str]) -> str:
    return re.sub(r"\D", "", imo or "")


def norm_name(name: Optional[str]) -> str:
    n = (name or "").strip()
    n = _PREFIX.sub("", n)
    return re.sub(r"[^a-z0-9]", "", n.lower())


@dataclass
class VesselRecord:
    name: Optional[str]
    imo: Optional[str]
    when: Optional[datetime] = None
    item: object = None  # whatever the caller wants carried through (e.g. the certificate)


@dataclass
class VesselCluster:
    records: list = field(default_factory=list)
    imos: set = field(default_factory=set)
    names: set = field(default_factory=set)

    def _latest(self, attr: str) -> Optional[str]:
        best, best_when = None, None
        for r in self.records:
            v = (getattr(r, attr) or "").strip()
            if not v:
                continue
            if best is None or (r.when and (best_when is None or r.when > best_when)):
                best, best_when = v, r.when
        return best

    @property
    def vessel_name(self) -> Optional[str]:
        return self._latest("name")

    @property
    def imo_no(self) -> Optional[str]:
        return self._latest("imo")

    @property
    def conflicting_imos(self) -> bool:
        return len(self.imos) > 1


def cluster_vessels(records: Iterable[VesselRecord]) -> list[VesselCluster]:
    records = [r for r in records if norm_imo(r.imo) or norm_name(r.name)]
    parent = list(range(len(records)))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def union(a: int, b: int) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    seen: dict = {}
    for i, r in enumerate(records):
        for key in (("imo", norm_imo(r.imo)), ("name", norm_name(r.name))):
            if not key[1]:
                continue
            if key in seen:
                union(i, seen[key])
            else:
                seen[key] = i

    groups: dict = {}
    for i, r in enumerate(records):
        groups.setdefault(find(i), VesselCluster()).records.append(r)
    clusters = list(groups.values())
    for c in clusters:
        c.imos = {norm_imo(r.imo) for r in c.records if norm_imo(r.imo)}
        c.names = {norm_name(r.name) for r in c.records if norm_name(r.name)}
    return clusters


def clusters_matching(clusters: list[VesselCluster], name: Optional[str], imo: Optional[str]) -> list[VesselCluster]:
    n, i = norm_name(name), norm_imo(imo)
    return [c for c in clusters if (i and i in c.imos) or (n and n in c.names)]
