import { describe, expect, it } from "vitest";
import { isValidImdbId, safeHttpUrl } from "../url";

describe("safeHttpUrl", () => {
  it("allows https and http URLs", () => {
    expect(safeHttpUrl("https://www.amctheatres.com/movie-theatres")).toBe(
      "https://www.amctheatres.com/movie-theatres"
    );
    expect(safeHttpUrl(" http://example.com/poster.jpg ")).toBe("http://example.com/poster.jpg");
  });

  it("rejects non-http schemes and invalid inputs", () => {
    expect(safeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(safeHttpUrl("not a url")).toBeNull();
    expect(safeHttpUrl("")).toBeNull();
    expect(safeHttpUrl(null)).toBeNull();
  });
});

describe("isValidImdbId", () => {
  it("accepts tt followed by digits only", () => {
    expect(isValidImdbId("tt1375666")).toBe(true);
    expect(isValidImdbId(" tt0111161 ")).toBe(true);
    expect(isValidImdbId("tt123/evil")).toBe(false);
    expect(isValidImdbId("12345")).toBe(false);
    expect(isValidImdbId(null)).toBe(false);
  });
});
