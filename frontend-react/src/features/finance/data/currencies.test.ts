import { beforeEach, describe, expect, it } from "vitest";
import { rateIsMissing, rememberRate, rememberedRate } from "./currencies";

describe("exchange rate guard", () => {
  beforeEach(() => localStorage.clear());

  it("USD never needs a rate", () => {
    expect(rateIsMissing("USD", 1)).toBe(false);
  });

  it("treats 0 and exactly 1 as not entered for other currencies", () => {
    expect(rateIsMissing("AOA", 0)).toBe(true);
    expect(rateIsMissing("AOA", 1)).toBe(true);
    expect(rateIsMissing("AOA", NaN)).toBe(true);
  });

  it("accepts a real rate", () => {
    expect(rateIsMissing("AOA", 912.5)).toBe(false);
  });

  it("remembers the last real rate per currency", () => {
    expect(rememberedRate("AOA")).toBe(0);
    rememberRate("AOA", 912.5);
    rememberRate("EUR", 0.92);
    expect(rememberedRate("AOA")).toBe(912.5);
    expect(rememberedRate("EUR")).toBe(0.92);
  });

  it("never remembers USD, 1 or invalid rates", () => {
    rememberRate("USD", 1);
    rememberRate("AOA", 1);
    rememberRate("AOA", 0);
    expect(rememberedRate("AOA")).toBe(0);
  });
});
