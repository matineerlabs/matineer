import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { MovieDetailPopover, hasMoviePopoverDetails } from "../MovieDetailPopover";
import type { Movie } from "../../../../types/api";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const createMockMovie = (overrides?: Partial<Movie>): Movie => ({
  title: "Dune: Part Two",
  runtime_min: 166,
  runtime_str: "2h 46m",
  poster_url: "https://amc-theatres-res.cloudinary.com/image/upload/dune2.jpg",
  rated: "PG-13",
  genre: "Action, Adventure, Sci-Fi",
  plot: "Paul Atreides unites with Chani and the Fremen while seeking revenge.",
  rt_score: "92%",
  audience_score: "95%",
  imdb_rating: "8.5",
  is_a_list_eligible: true,
  all_formats: ["Dolby Cinema at AMC", "IMAX with Laser at AMC"],
  program_labels: ["Fan Faves"],
  ...overrides,
});

describe("MovieDetailPopover", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
    container = null;
    root = null;
  });

  it("renders title, runtime, MPAA rating, review ratings, genres, and synopsis", () => {
    const movie = createMockMovie();
    act(() => {
      root?.render(<MovieDetailPopover movie={movie} />);
    });

    expect(container?.textContent).toContain("Dune: Part Two");
    expect(container?.textContent).toContain("2h 46m");
    expect(container?.textContent).toContain("PG-13");
    expect(container?.textContent).toContain("92%");
    expect(container?.textContent).toContain("95%");
    expect(container?.textContent).toContain("8.5");
    expect(container?.textContent).toContain("Action");
    expect(container?.textContent).toContain("Adventure");
    expect(container?.textContent).toContain("Sci-Fi");
    expect(container?.textContent).toContain(
      "Paul Atreides unites with Chani and the Fremen while seeking revenge."
    );
    expect(container?.textContent).not.toContain("Fan Faves");
    expect(container?.textContent).not.toContain("Dolby Cinema at AMC");
  });

  it("returns null when only year is available", () => {
    const movie = createMockMovie({
      genre: null,
      plot: null,
      released: null,
      year: "2024",
      backdrop_url: null,
    });
    expect(hasMoviePopoverDetails(movie)).toBe(false);
    act(() => {
      root?.render(<MovieDetailPopover movie={movie} />);
    });

    expect(container?.querySelector('[role="tooltip"]')).toBeNull();
  });

  it("returns null when backdrop fails and only year remains", () => {
    const movie = createMockMovie({
      genre: null,
      plot: null,
      released: null,
      year: "2024",
      backdrop_url: "https://image.tmdb.org/t/p/w780/broken.jpg",
    });
    act(() => {
      root?.render(<MovieDetailPopover movie={movie} />);
    });
    const img = container?.querySelector("img");
    expect(img).not.toBeNull();

    act(() => {
      img!.dispatchEvent(new Event("error"));
    });

    expect(container?.querySelector('[role="tooltip"]')).toBeNull();
  });

  it("returns null when no popover metadata is available", () => {
    const movie = createMockMovie({
      genre: null,
      plot: null,
      year: null,
      released: null,
      backdrop_url: null,
    });
    act(() => {
      root?.render(<MovieDetailPopover movie={movie} />);
    });

    expect(container?.querySelector('[role="tooltip"]')).toBeNull();
  });

  it("renders formatted release date and backdrop image when available", () => {
    const movie = createMockMovie({
      released: "2024-03-01",
      year: "2024",
      backdrop_url: "https://image.tmdb.org/t/p/w780/dune2-backdrop.jpg",
    });

    act(() => {
      root?.render(<MovieDetailPopover movie={movie} />);
    });

    expect(container?.textContent).toContain("Released Mar 1, 2024");
    const img = container?.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.getAttribute("src")).toBe("https://image.tmdb.org/t/p/w780/dune2-backdrop.jpg");
  });

  it("hides backdrop image after onError fires", () => {
    const movie = createMockMovie({
      backdrop_url: "https://image.tmdb.org/t/p/w780/broken.jpg",
    });

    act(() => {
      root?.render(<MovieDetailPopover movie={movie} />);
    });

    const img = container?.querySelector("img");
    expect(img).not.toBeNull();

    act(() => {
      img!.dispatchEvent(new Event("error"));
    });

    expect(container?.querySelector("img")).toBeNull();
  });

  it("falls back to year when exact release date is missing", () => {
    const movie = createMockMovie({ released: null, year: "1975" });

    act(() => {
      root?.render(<MovieDetailPopover movie={movie} />);
    });

    expect(container?.textContent).toContain("1975");
  });

  it("uses Releasing label for future release dates", () => {
    const movie = createMockMovie({ released: "2099-07-04", year: "2099" });

    act(() => {
      root?.render(<MovieDetailPopover movie={movie} />);
    });

    expect(container?.textContent).toContain("Releasing Jul 4, 2099");
  });

  it("handles mouse events for popover dwell time", () => {
    const onEnter = vi.fn();
    const onLeave = vi.fn();
    const movie = createMockMovie();

    act(() => {
      root?.render(
        <MovieDetailPopover
          movie={movie}
          onMouseEnter={onEnter}
          onMouseLeave={onLeave}
        />
      );
    });

    const popover = container?.querySelector('[role="tooltip"]');
    expect(popover).not.toBeNull();

    act(() => {
      popover?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      popover?.dispatchEvent(new MouseEvent("mouseenter"));
    });
    expect(onEnter).toHaveBeenCalled();

    act(() => {
      popover?.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
      popover?.dispatchEvent(new MouseEvent("mouseleave"));
    });
    expect(onLeave).toHaveBeenCalled();
  });
});
