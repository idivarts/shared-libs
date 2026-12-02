import { ICollection } from "../../collections";
import { Attachment } from "../constants/attachment";
import { ContentFormat } from "../constants/content-format";
import { ExternalLink } from "../constants/external-link";
import { Platform } from "../constants/platform";
import { IComment } from "./comments";
import { IContentCompositionRef } from "./composition";
import { IContentAudio, IContentDesignRef } from "./design";
import { IContentDesignV3Ref } from "./design-v3";
import { IPublicShareRef } from "./share-links";

export enum ContentStatus {
    Draft = "draft",                     // Content is being drafted by the manager/influencer
    InProgress = "in_progress",          // Actively being worked on (between Draft and review)
    PendingReview = "review_pending",    // Submitted for brand review before scheduling
    Approved = "approved",               // Brand approved — ready to be scheduled or posted
    Scheduled = "scheduled",             // postingTimeStamp is set; will go live at that time
    Publishing = "publishing",           // Publish-now job in flight — per-social results filling in
    Posted = "posted",                   // Published on every targeted platform
    PartiallyFailed = "partially_failed",// Published on some platforms; at least one failed
    Failed = "failed",                   // Every targeted platform failed to publish
    Rejected = "rejected",               // Brand rejected this revision — needs rework
}

/**
 * Per-destination outcome of a publish run, written by the backend publish
 * worker onto the content doc. One entry per targeted destination; the brand app
 * renders these rows live via its Firestore subscription. Mirrors the backend
 * `ContentPublishResult` struct (content.go).
 */
export interface IContentPublishResult {
    /** The connected account this row is for (matches `ContentDestination.socialAccountId`). */
    socialAccountId?: string;
    platform: string;
    username?: string;
    status: "publishing" | "published" | "failed" | "skipped";
    /** Platform post/media id once published. */
    postId?: string;
    /** Permalink to the live post, when the platform returns one. */
    url?: string;
    /** Human-readable failure reason (shown inline on the failed row). */
    error?: string;
    /** Recovery hint for the UI: fix the content, retry, or reconnect the account. */
    errorKind?: "validation" | "transient" | "auth";
    /** Epoch ms this row resolved. */
    at?: number;
}

/**
 * Per-platform publishing extras that don't fit the shared caption/attachment
 * model. A FLAT, namespaced-by-prefix bag (not a nested map) so it stays
 * backward-compatible with the original youtube / reddit fields and maps 1:1 to
 * the backend `ContentPlatformOptions` struct (content.go).
 *
 * These live on a content's generic `platformOptions` AND on each per-platform
 * variation (see {@link IContentVariation}). At publish time the variation's
 * options win over the generic ones for that platform.
 *
 * The set of fields the UI actually renders per platform is driven by the
 * registry in `constants/platform-fields.ts` — keep the two in sync.
 */
export interface IPlatformOptions {
    // ── Instagram ──────────────────────────────────────────────────────────
    instagramLocation?: string;     // free-text location label (location_id resolved server-side)
    instagramAltText?: string;      // accessibility alt text for the first image
    instagramFirstComment?: string; // auto-posted first comment (common hashtag stash)

    // ── Facebook ───────────────────────────────────────────────────────────
    facebookFirstComment?: string;

    // ── LinkedIn (personal + page share the same option keys) ──────────────
    linkedinVisibility?: "PUBLIC" | "CONNECTIONS" | "LOGGED_IN";
    linkedinFirstComment?: string;
    linkedinAltText?: string;

    // ── Twitter / X ────────────────────────────────────────────────────────
    // When `twitterThread` has >1 entry the post goes out as a self-reply chain.
    // Empty/absent → the shared caption is auto-split at publish time.
    twitterThread?: string[];
    twitterReplySettings?: "everyone" | "following" | "mentionedUsers" | "subscribers";
    twitterQuoteTweetId?: string;
    twitterAltText?: string;

    // ── YouTube ────────────────────────────────────────────────────────────
    youtubeTitle?: string;
    youtubeDescription?: string;
    youtubeTags?: string[];
    youtubeCategoryId?: string;
    youtubePrivacy?: "public" | "private" | "unlisted";
    youtubeMadeForKids?: boolean;
    youtubePlaylistId?: string;

    // ── Reddit ─────────────────────────────────────────────────────────────
    redditSubreddit?: string;
    redditTitle?: string;
    redditFlairId?: string;
    redditFlairText?: string;
    redditNsfw?: boolean;
    redditSpoiler?: boolean;
    redditSendReplies?: boolean;
}

export interface IContent {
    title: string;     // Short label for the content piece (e.g., "Diwali unboxing reel")
    managerId: string; // Manager who created or owns this content record

    // Optionally linked to an influencer who is creating/delivering this content
    userId?: string;

    // Optionally linked to a contract deliverable — when content originates from a collab
    contractId?: string;
    collaborationId?: string;

    // Optionally linked to a strategy this content is part of
    strategyId?: string;

    // AI-write-only: populated when content is authored by AI (push-to-calendar
    // or the calendar chat's create_content tool). No UI may let a user add or
    // edit this field.
    contentPillars?: string[];

    // Platforms this content is planned for (the publishing INTENT). Chosen at
    // creation; `destinations` below are the concrete connected accounts picked
    // at publish time and must each target one of these platforms.
    platforms: Platform[];

    /**
     * @deprecated Legacy single-platform field (capitalised string, e.g.
     * "Instagram"). Superseded by `platforms`. Still read for backward-compat
     * coercion of old documents — never written by new code.
     */
    platform?: string;

    contentFormat: ContentFormat; // One format per content piece (see ContentFormatEnum)

    status: ContentStatus;

    description?: string; // Brief creative brief or description for this piece

    // Epoch timestamp — this is the single source of truth for calendar placement.
    // When set, the content appears on the calendar at this date/time.
    // Null/undefined means the content is unscheduled (not yet on the calendar).
    postingTimeStamp?: number;

    attachments?: Attachment[]; // Media files: reference images, drafts, final videos

    // Live state of an AI image-generation job, written by the backend websocket
    // handler. Lets the app render progress + the finished image from its
    // Firestore subscription, independent of the websocket that started the job.
    imageGeneration?: IImageGeneration;

    // Dedicated AI thread (ai_conversations doc, module="media") for this
    // content's image generate/enhance iterations. Stamped by the backend on the
    // first generation; enables context-aware "Enhance" on subsequent prompts.
    mediaConversationId?: string;

    // ── AI Studio (HTML design editor) ─────────────────────────────────────
    // How the current media was produced — the authoritative "media lane" of a
    // content, driving which creation surface the app shows:
    //   "ai"       → HTML design authored in the Design Studio (render via designRef)
    //   "ai-image" → photoreal image(s) from AI image generation (see imageGeneration)
    //   "upload"   → asset(s) the user picked themselves
    //   "canva"    → designed in Canva via the deep-edit bridge
    //   undefined  → legacy content written before this field was stamped; the
    //                app falls back to deriving the lane from designRef/attachments.
    // Keep in sync with backend content.go `Source`.
    source?: "ai" | "ai-image" | "upload" | "canva";
    // Pointer to the current HTML design revision + its captured render.
    designRef?: IContentDesignRef;
    // Pointer to the current composition (timeline) revision, once a timeline
    // has been authored. A composition WINS over designRef as the content's
    // media: it is the thing the user arranged, and the design is one clip
    // inside it. Absent on every content nobody has opened the timeline on,
    // which still renders via designRef through a one-clip composition.
    compositionRef?: IContentCompositionRef;
    // Pointer to this content's Design Studio v3 film, when it has one.
    //
    // Unrelated to designRef/compositionRef above, which are v2: those point at
    // revisions stored UNDER this content, while a v3 design is its own
    // document and merely carries this content's id. A content can only have
    // one of the two kinds, because only one surface authored it.
    //
    // `previewUrl` is the one that matters before a render: it plays the film
    // as it stands, which is what makes a freshly written design visible on
    // the post rather than only inside the studio.
    designV3Ref?: IContentDesignV3Ref;
    // Generated music/voiceover attached to a video content (muxed at render).
    audio?: IContentAudio;
    // Canva deep-edit bridge references.
    canvaDesignId?: string;
    exportedAssetRef?: string;

    // External links relevant to this content (moodboard, brief docs, competitor examples)
    externalLinks?: ExternalLink[];

    notes?: string; // Manager notes or creative direction for the influencer

    // Social copy fields — filled out once the content is being produced
    caption?: string;      // Social media caption text for the post
    hashtags?: string;     // Hashtag string (e.g. "#IndianBrand #D2C #Reel")
    timeOfPosting?: string; // Time of day for posting precision, "HH:MM" 24-hour format
    script?: string;       // Full script or copy for video/reel content
    imagePrompt?: string;  // AI image generation prompt for visual content planning

    // History of revision requests — appended each time a rejection is issued
    revisionNotes?: string[];

    // Connected social accounts this content will be published / scheduled to.
    destinations?: ContentDestination[];

    // Per-platform publishing extras (YouTube title/visibility, Reddit subreddit
    // /title/flair, Twitter thread, LinkedIn visibility, …). Mirrors the backend
    // ContentPlatformOptions (content.go). See {@link IPlatformOptions}.
    platformOptions?: IPlatformOptions;

    // Publish immediately ("now") or at `scheduledAt` ("scheduled").
    scheduleMode?: "now" | "scheduled";

    // Epoch ms when a scheduled post should go live (precise publish time —
    // distinct from `postingTimeStamp`, which is the date used for calendar placement).
    scheduledAt?: number;

    // Step Functions execution ARN for the scheduled-publish job (from delayed_sqs).
    // Stored so the schedule can be cancelled / rescheduled via StopExecutions.
    scheduleExecutionArn?: string;

    // Per-platform published post IDs, keyed by platform (e.g. { instagram: "...", facebook: "..." }).
    publishedIds?: Record<string, string>;

    // Failure reason set by the publish consumer when status transitions to a failed publish.
    publishError?: string;

    // Per-destination publish outcome (in-flight / published / failed with a
    // reason), one entry per targeted destination. Source of truth for the brand
    // app's per-social publish status UI. See {@link IContentPublishResult}.
    publishResults?: IContentPublishResult[];

    // URL of the live post once status reaches Posted
    postedUrl?: string;

    // Whether this content piece has been manually archived by the brand
    isArchived: boolean;

    /**
     * Cached count of comments on this content item.
     * Incremented client-side when a comment is added so calendar item badges
     * can display the count without querying the comments subcollection.
     */
    commentCount?: number;

    // Performance metrics captured after the content goes live
    metrics?: ContentMetrics;

    // Latest virality score for `script`, written by the backend scorer
    // (POST /api/ai/content/score). Latest-only on purpose: scoring costs five
    // model calls, so the panel reads this rather than re-scoring on open.
    // See {@link IViralityScore}.
    viralityScore?: IViralityScore;

    // Latest virality score for the DESIGN, written by the backend scorer
    // (content_gen task "design_score" over the websocket). Same shape as
    // `viralityScore`, different subject: a content can legitimately have both
    // a script and a design, and they are judged separately.
    designScore?: IViralityScore;

    createdAt: number; // Epoch timestamp of initial record creation
    updatedAt: number; // Epoch timestamp updated on every write to this document

    // ── Public sharing ─────────────────────────────────────────────────────
    /**
     * Set when this content piece is published as a public, view-only share
     * link. When `publicShare.enabled` is true, Firestore rules permit
     * anonymous reads of this document (and its comments, for logged-in
     * non-members). `token` maps back to the `shareLinks/{token}` doc.
     */
    publicShare?: IPublicShareRef;

    comments?: ICollection<IComment>; // Comments on the content piece (for feedback and discussion)
}

/** A connected social account a content piece is published / scheduled to. */
export interface ContentDestination {
    socialAccountId: string;
    platform: Platform;
    username?: string;
}

/** Live state of a backend-driven AI image-generation job for a content piece. */
export interface IImageGeneration {
    status: "generating" | "done" | "error";
    prompt?: string;
    error?: string;
    requestedCount?: number;
    completedCount?: number;
    startedAt?: number; // epoch ms
    updatedAt?: number; // epoch ms
}

export interface ContentMetrics {
    views?: number;
    likes?: number;
    comments?: number;
    shares?: number;
    impressions?: number;
    reach?: number;
    saves?: number; // Saves/bookmarks — particularly relevant for Instagram content
    engagementRate?: number; // Computed: (likes + comments + saves) / reach * 100
}

// ── Virality score ─────────────────────────────────────────────────────────
// Mirrors the backend `ViralityScore` in
// internal/trendlyapis/ai/virality_score.go. The score is NOT a virality
// prediction: pre-publication virality is dominated by channel size, not by
// the content. It measures conformance to the craft that drives the metrics
// the platforms demonstrably rank on. The UI carries that framing.

/** One failed deterministic check from the script validator. */
export interface IViralityProblem {
    id: string; // Stable check id, e.g. "D7"
    severity: "warn" | "cap" | "fatal";
    message: string; // Phrased as an instruction, not a diagnostic
}

/** One rubric criterion, scored 0 (not met) / 1 (adequate) / 2 (exemplary). */
export interface IViralityCriterion {
    id: string; // e.g. "H3"
    score: number;
    note?: string; // Only present when the score is 0 or 1
    /** True when a deterministic check decided this, not the judge. */
    prefilled?: boolean;
}

/** One of the five weighted dimensions, rolled up to 0–100. */
export interface IViralityDimension {
    key: "hook" | "body" | "action" | "share" | "fit";
    label: string;
    weight: number; // Percent contribution to `overall`
    score: number;  // 0–100
    criteria: IViralityCriterion[];
}

/** A ceiling the deterministic checks imposed on `overall`. */
export interface IViralityCap {
    at: number;
    reason: string;
}

/** A ranked, actionable repair for the weakest criteria. */
export interface IViralityFix {
    criterion: string;
    dimension: string;
    message: string;
}

export interface IViralityScore {
    overall: number; // 0–100
    /**
     * Band for `overall`: Rework / Weak / Publishable / Strong / Exceptional.
     * The band is what the UI leads with — it is markedly more stable between
     * runs than the integer, which can move several points on a script that
     * sits near a boundary.
     */
    band: string;
    cap?: IViralityCap;
    dimensions: IViralityDimension[];
    fixes: IViralityFix[];
    problems?: IViralityProblem[];
    rubricVersion: string;
    judgeModel: string;
    scoredAt: number; // epoch ms
}
