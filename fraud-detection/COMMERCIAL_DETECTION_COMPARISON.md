# Commercial detection comparison

Research date 3 December 2026. Vendor documentation provides a capability description, not a full proprietary architecture or an independent accuracy benchmark.

| Provider | Publicly documented method and evidence | Applicability to Zesk |
|---|---|---|
| HypeAuditor | Creator and audience analytics products provide audience-quality context. Exact internal models, training data, human adjudication and feedback loops are not disclosed in the reviewed pages. [Vendor](https://hypeauditor.com/) | Potential licensed creator context only after terms, rights, data origin and privacy review. |
| Modash | Audience authenticity reporting describes follower/account credibility. [Vendor help](https://help.modash.io/en/articles/5649607-fake-followers-101-understanding-audience-quality) | Follower assessment is not proof of fake video views. Contract and platform data rights need review. |
| AppsFlyer Protect360 | Uses attribution signals, machine learning, behavioral analysis, validation rules and post-attribution detection. [Vendor guide](https://support.appsflyer.com/hc/en-us/articles/218254203-Protect360-anti-fraud-guide) | Device and install data address a different flow. Retrospective evidence and reviewer workflows are transferable concepts. |
| Cloudflare Bot Management | Describes multiple request-level engines and network-based ML. [Vendor architecture](https://developers.cloudflare.com/reference-architecture/diagrams/bots/bot-management/) | Useful for traffic directed to Zesk, subject to approval. It cannot observe the underlying viewers of a social platform video. |
| DataDome | Describes signature, behavioral and reputational models for protected traffic. [Vendor documentation](https://docs.datadome.co/docs/threat-detection) | Applies to first-party protected requests, not external video-view authenticity. |

Potential signals require separate authorization and review.

| Evidence | Availability and authorization | Privacy and relevance |
|---|---|---|
| YouTube daily views, likes and watch time | Channel-owner OAuth and supported report combinations. [Google](https://developers.google.com/youtube/analytics/channel_reports) | Aggregates need purpose, sharing and retention review. They provide context but not viewer-level intent. |
| Instagram media insights | Professional account, endpoint permissions and applicable app review. [Meta](https://developers.facebook.com/documentation/instagram-platform/insights) | Media and promoted-surface definitions differ. Counts do not prove artificial engagement. |
| TikTok public-post counters | User-authorized video.list for Display API. [TikTok](https://developers.tiktok.com/docs/en/tiktok-api-v2-video-list) | Snapshot counters do not supply exact historical daily increments or viewer identities. |
| Licensed creator or audience reports | Vendor agreement, platform rights and creator/data-subject permissions require verification. | Estimated follower characteristics are distinct from video-view labels. Contractual use, onward sharing and deletion must be resolved. |
| First-party Zesk submissions and sessions | Available only after Zesk identity, privacy and retention approvals. | Can support claim history and protect Zesk-owned flows. First-party request signals cannot identify video-platform viewers. |

Independent adjudication and false-positive protection require explicit ownership and policy design. No vendor was contacted or connected.
