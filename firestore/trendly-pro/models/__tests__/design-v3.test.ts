import {
    ALL_DESIGN_KINDS,
    designExportsForCut,
    IDesignExport,
    normalizeDesignKind,
    normalizeSlideKind,
} from "../design-v3";

/**
 * Two rules, both of which fail silently in the app rather than throwing.
 *
 * A design made before "kind" existed carries no kind at all, and comparing a
 * raw value to "film" draws every one of them as something they are not. A
 * carousel's exports arrive in the order its renders FINISHED, so a screen that
 * trusts document order publishes or previews the slides shuffled — and nothing
 * about the result says why.
 */
describe("design kinds", () => {
    it("reads an absent or unrecognised kind as a film", () => {
        expect(normalizeDesignKind(undefined)).toBe("film");
        expect(normalizeDesignKind(null)).toBe("film");
        expect(normalizeDesignKind("")).toBe("film");
        // A backend ahead of this build is still a design that works.
        expect(normalizeDesignKind("montage")).toBe("film");
    });

    it("keeps the kinds it knows", () => {
        expect(normalizeDesignKind("still")).toBe("still");
        expect(normalizeDesignKind("slides")).toBe("slides");
        expect(ALL_DESIGN_KINDS).toEqual(["film", "still", "slides"]);
    });

    // A carousel of photographs should not have to say "still" ten times.
    it("reads an absent slide kind as a still", () => {
        expect(normalizeSlideKind(undefined)).toBe("still");
        expect(normalizeSlideKind("")).toBe("still");
        expect(normalizeSlideKind("motion")).toBe("motion");
    });
});

describe("designExportsForCut", () => {
    const exports: IDesignExport[] = [
        { index: 2, type: "image", url: "c.png" },
        { index: 0, type: "image", url: "a.png" },
        { index: 1, type: "video", url: "b.mp4" },
        { index: 0, cutKey: "tiktok", type: "video", url: "t0.mp4" },
    ];

    it("returns the master's exports in publish order", () => {
        expect(designExportsForCut(exports).map((e) => e.url)).toEqual([
            "a.png",
            "b.mp4",
            "c.png",
        ]);
    });

    it("never mixes one cut's files with another's", () => {
        expect(designExportsForCut(exports, "tiktok").map((e) => e.url)).toEqual(["t0.mp4"]);
        expect(designExportsForCut(exports, "youtube")).toEqual([]);
    });

    it("is empty, not undefined, for a design that has rendered nothing", () => {
        expect(designExportsForCut(undefined)).toEqual([]);
        expect(designExportsForCut([])).toEqual([]);
    });

    // The caller is usually holding a live snapshot; sorting it in place would
    // reorder a list another component is rendering from.
    it("does not reorder the array it was given", () => {
        designExportsForCut(exports);
        expect(exports.map((e) => e.index)).toEqual([2, 0, 1, 0]);
    });
});
