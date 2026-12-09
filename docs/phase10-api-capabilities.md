# Phase 10 official API capability notes

Checked 2026-12-09 against official developer documentation. This matrix records documented endpoint capability, not an integration claim. SM Automation currently has no OAuth flow, API credentials, live HTTP transport, or authorized platform session. Every integration status stays `unavailable`; queue executor remains mock-only.

| Platform | Documented publishing surface | Required authorization and access | Important API constraints |
| --- | --- | --- | --- |
| Facebook | Meta Graph API Pages `POST /{page-id}/feed` for message/link posts | Page access token; `pages_manage_posts`, `pages_read_engagement`, `pages_show_list`; Page `CREATE_CONTENT` task | Page publishing; this project does not claim personal-profile publishing. Media publishing requires separate endpoint workflows. |
| Instagram | Instagram Platform media-container creation then `POST /{ig-user-id}/media_publish` | Business or Creator account; `instagram_basic` and `instagram_content_publish` (or Instagram Login equivalents); applicable Page/account tasks and app access | Media upload/container lifecycle not implemented. Meta enforces account publishing rate limits; current docs list 100 API-published posts per rolling 24 hours in publishing overview and endpoint-specific docs may show differing limits, so app must read current official limits before any future live execution. |
| Threads | Threads API container creation then `/threads_publish` | `threads_basic` for API calls and `threads_content_publish` for publishing; advanced access or app tester relationship | Container processing, media formats, and user permission flows are not implemented. |
| TikTok | Content Posting API video/photo publish flows | `video.publish`; fetch latest `creator_info`, require user-selected privacy/interaction settings and consent; audit for public visibility | Unaudited apps limited to `SELF_ONLY`, up to 5 users posting per 24 hours, and additional creator/post caps. Creator UX, upload and audit are absent. |

## Sources

- Facebook Pages feed: https://developers.facebook.com/docs/graph-api/reference/page/feed/
- Instagram Content Publishing: https://developers.facebook.com/documentation/instagram-platform/content-publishing
- Threads posts: https://developers.facebook.com/documentation/threads/posts
- Threads publishing: https://developers.facebook.com/documentation/threads/reference/publishing
- TikTok Content Posting API: https://developers.tiktok.com/doc/content-posting-api-get-started/
- TikTok Content Sharing Guidelines: https://developers.tiktok.com/doc/content-sharing-guidelines/

## Runtime truth

- `facebook`, `instagram`, `threads`, and `tiktok` report `unavailable`.
- Local account labels do not establish connected/authenticated accounts.
- Draft validation is local only and never validates API authorization.
- Queue run requires an assigned matching account and current approved/scheduled draft, then fails as `user_action_required` because mock session validation is unavailable.
- No live post, OAuth exchange, API request, retry, or credential handling occurs.
- Next authorized implementation must first add approved per-platform authentication and secret lifecycle, capability-specific content/media validation, user consent where required, API rate-limit/error handling, and suitable non-production API test accounts. No such work is included in Phase 10.
