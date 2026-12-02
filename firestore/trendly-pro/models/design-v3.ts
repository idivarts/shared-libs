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
