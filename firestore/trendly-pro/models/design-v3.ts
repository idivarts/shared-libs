import { Platform } from "../constants/platform";

/**
 * The pointer a content carries to its Design Studio v3 film.
 *
 * ── Why a separate file from design.ts ────────────────────────────────────
 * `design.ts` is v2: a design is an immutable HTML revision stored UNDER the
 * content (`contents/{id}/designs/{revId}`), and `IContentDesignRef` points at
 * one. v3 inverts that — a design is its own document at
 * `brands/{b}/designs/{designId}` and the link to a content is a field on it —
 * so the two pointers have nothing in common but the word "design".
 *
 * Keeping them apart is also what lets the v2 file be deleted in one piece
 * when v2 goes, rather than picked apart around a v3 type that happened to be
 * living in it.
 *
 * ── Why the content needs a pointer at all ────────────────────────────────
 * The link already exists in the other direction: the design carries
 * `contentId`, and the API can list a content's designs with
 * `?contentId=`. But the content detail page already subscribes to its own
 * document, so a field here means the film appears on the post the moment it
 * is written — no extra request, no poll, and it survives a reload.
 *
 * ⚠️ BACKEND-WRITTEN, CLIENT-READ. Two writers, by design, and they write
 * DIFFERENT keys into the same map:
 *
 *   previewUrl / durationMs / width / height  ← the author job, when the film
 *                                               is written (Go, SetBrandDesignProject)
 *   renderUrl / renderedAt                    ← the render worker, when the
 *                                               MP4 lands (services/render-worker)
 *
 * Both merge rather than replace, so a render does not erase the player and
 * an edit does not erase the render. A client that wrote here could point a
 * post at another brand's film.
 */
export interface IContentDesignV3Ref {
    /** The design document: `brands/{brandId}/designs/{designId}`. */
    designId: string;
    /**
     * A page that PLAYS the film live, before any render — this is what makes
     * an unrendered design viewable on the content.
     *
     * Absent while the film is still being written, and CLEARED by a rewrite
     * whose player could not be produced: an absent player means "nothing to
     * play yet", never "play the last one".
     */
    previewUrl?: string;
    /** Film length in ms, once a project has been authored. */
    durationMs?: number;
    /** The canvas the film was authored at. */
    width?: number;
    height?: number;
    /** The exported MP4. Only ever written by the render worker. */
    renderUrl?: string;
    /** When that render landed (ms). */
    renderedAt?: number;
    /** When the authoring side of this pointer last changed (ms). */
    updatedAt?: number;
}

/**
 * What a design IS: a film, a still, or a carousel of slides.
 *
 * Mirrors the backend's DesignKind* constants (design_shape.go). A design was
 * a film and nothing else until photos and carousels existed, so EVERY design
 * that already exists carries no kind at all — the field is ABSENT on the
 * wire, not empty.
 *
 * ⚠️ Read it through {@link normalizeDesignKind}. Comparing a raw value to
 * "film" gets every one of those designs wrong, and the symptom is a working
 * design drawn as something it is not.
 */
export type DesignKind = "film" | "still" | "slides";

/** Every kind, in canonical order. */
export const ALL_DESIGN_KINDS: DesignKind[] = ["film", "still", "slides"];

/**
 * Coerces whatever the backend sent into a kind, falling back to film.
 *
 * Absent is the normal case, not a defect, and an unrecognised string is a
 * backend ahead of this build. Both are films as far as any screen is
 * concerned, and refusing either would blank a design that works.
 */
export function normalizeDesignKind(v: string | null | undefined): DesignKind {
    return v === "still" || v === "slides" ? v : "film";
}

/**
 * How one SCENE of a slides design exports, carried as `data-slide` on the
 * scene element.
 *
 * A carousel of photographs should not have to say "still" ten times, so no
 * attribute means still — the common case by a distance.
 */
export type DesignSlideKind = "still" | "motion";

/** Coerces `data-slide`, defaulting to a still. */
export function normalizeSlideKind(v: string | null | undefined): DesignSlideKind {
    return v === "motion" ? "motion" : "still";
}

/**
 * What an export IS. Deliberately the same two strings `Attachment["type"]`
 * uses, because an export BECOMES an attachment and a translation table
 * between the two would be one more place for them to disagree.
 */
export type DesignExportType = "image" | "video";

/**
 * One file a design produced.
 *
 * ── Why a list replaced a single URL ──────────────────────────────────────
 * `renderUrl` is one string, and a post got exactly one video attachment from
 * it. A carousel is N files in a deliberate order and a per-platform cut is N
 * files belonging to different destinations — neither fits in a string.
 * `renderUrl` stays, and stays authoritative for the master cut's single film,
 * so every reader that knows only about it keeps working.
 *
 * ⚠️ BACKEND-WRITTEN, CLIENT-READ, like the design document itself. The
 * ordered list is what the publish path resolves a post's attachments from.
 */
export interface IDesignExport {
    /**
     * Publish order, 0-based, WITHIN the cut — the carousel's slide order.
     *
     * ⚠️ NOT the order the entries appear in. Exports are appended as renders
     * land and a retried slide lands after its successors, so document order is
     * finish order. Sort on this (see {@link designExportsForCut}); a carousel
     * built from the wrong one publishes in the wrong order, which is invisible
     * until somebody looks at the post.
     */
    index: number;
    /**
     * Which cut produced this file. Absent is the MASTER cut — the design's own
     * index.html, laid out for nowhere in particular — which is what every
     * design has and most designs only ever have.
     */
    cutKey?: string;
    /** "image" or "video". A carousel may hold both. */
    type: DesignExportType;
    url: string;
    /**
     * A still for a video export, where one was made. A carousel's image
     * exports have none: they ARE the still.
     */
    posterUrl?: string;
    /**
     * Small copy for the strips and chips that draw a 1080px file at ~128px.
     * Optional: nothing breaks without it, the strip just downloads the full
     * file.
     */
    thumbUrl?: string;
    width?: number;
    height?: number;
    /**
     * Set on a video export only. Absent on an image is "not a duration", not
     * "a zero-length film".
     */
    durationMs?: number;
    /**
     * The scene this file came out of, on a slides design. Kept so a per-slide
     * re-export finds the entry it replaces without counting, and so the editor
     * can say WHICH slide failed rather than "slide 4".
     */
    sceneId?: string;
    bytes?: number;
    /** When this file landed (ms). */
    createdAt?: number;
}

/**
 * A cut's render state. The same four words the design statuses use, so a chip
 * and a design header can be drawn from one vocabulary.
 *
 * `stale` is the one that does not exist elsewhere: rendered, then edited — the
 * file is real but it is not what the cut says any more.
 */
export type DesignCutRenderStatus =
    | "pending"
    | "rendering"
    | "rendered"
    | "stale"
    | "failed";

/**
 * One platform's layout of a design.
 *
 * ── Why a cut is a platform and not an aspect ratio ───────────────────────
 * Reels, TikTok and Shorts all take 1080x1920, and the renderer ships THREE
 * safe-zone presets for them, because TikTok's action rail is wider and each
 * app's caption furniture sits differently. One shared 9:16 film could only be
 * laid out to the narrowest of the three; a cut per platform uses that
 * platform's own band. So the key is the platform, `platforms` usually holds
 * exactly one entry, and three cuts that merely share a shape is the correct
 * answer rather than a redundancy.
 *
 * ── What a cut is NOT ─────────────────────────────────────────────────────
 * A cut is not where the film lives. It says where a design is LAID OUT; what
 * came out of it is an entry in the design's exports tagged with this cut's
 * key. The cut carries `renderStatus` and nothing else about its output.
 */
export interface IDesignCut {
    /**
     * The platform this cut is for — "instagram", "tiktok", "youtube". It is
     * the join to {@link IDesignExport.cutKey} and it is never empty: "" is
     * reserved for the master.
     */
    key: string;
    /** What the chip says: "Instagram Reels", "TikTok". */
    name?: string;
    /**
     * The root document inside the project, a SIBLING of index.html — e.g.
     * "cuts/instagram-feed.html". The renderer enters the named document and
     * reads ITS canvas, ignoring index.html's.
     */
    src: string;
    /** The canvas this cut is laid out at, read off its own document. */
    width?: number;
    height?: number;
    /**
     * This cut's own length. A 16:9 version is often longer than the vertical,
     * which is why it is here rather than shared with the design's format.
     */
    durationMs?: number;
    /**
     * The destinations this cut serves. Usually one — see the note above on
     * why — but a list, because two destinations can genuinely share a layout
     * (a personal LinkedIn and a LinkedIn page).
     */
    platforms?: Platform[];
    renderStatus?: DesignCutRenderStatus;
    /**
     * When this cut last produced a file, and the revision it was produced
     * from. The PAIR is what makes "rendered, then edited" distinguishable
     * from "rendered" — a timestamp alone cannot tell the two apart across an
     * edit.
     */
    renderedAt?: number;
    renderedPrefix?: string;
    /**
     * What the safe-zone gate said about this cut, by name. A failing cut is
     * WARNED ABOUT, never blocked: a decorative shape inside the band is no
     * reason to refuse somebody's export.
     */
    checkWarnings?: string[];
    /**
     * A real frame of this cut's own film. Without it a chip can only show an
     * aspect-ratio icon.
     */
    thumbUrl?: string;
    createdAt?: number;
    updatedAt?: number;
}

/**
 * One cut's exports, in PUBLISH order.
 *
 * ⚠️ Sorted here, not trusted from the document — see
 * {@link IDesignExport.index}. One implementation rather than one per screen,
 * because every screen that forgets it publishes or previews a carousel in
 * finish order and nothing about the result says why.
 *
 * `cutKey` omitted asks for the master's exports, which is what a design with
 * no cuts has.
 */
export function designExportsForCut(
    exports: IDesignExport[] | undefined,
    cutKey?: string,
): IDesignExport[] {
    const key = cutKey ?? "";
    return (exports ?? [])
        .filter((e) => (e.cutKey ?? "") === key)
        .sort((a, b) => a.index - b.index);
}
