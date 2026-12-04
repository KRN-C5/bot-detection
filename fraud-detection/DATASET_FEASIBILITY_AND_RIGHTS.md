# Dataset feasibility and rights

Reviewed 3 December 2026. No dataset was downloaded in this phase. Platform permissions and legal review remain necessary before acquisition or use.

| Source | Target and collection | Features and applicability | Rights, privacy and leakage |
|---|---|---|---|
| [Web robot detection](https://zenodo.org/records/3477932) | University library sessions labeled using user-agent parsing, heuristics and review. | Session content features, not creator video metrics. | CC BY 4.0 on the reviewed CSV. Session identifiers can be linkable. Labels partly encode heuristic rules and complete-session features may leak future information. |
| [Cresci 2017](https://botometer.osome.iu.edu/bot-repository/datasets.html) | Selected social account categories, including spambots and genuine accounts. | Account and posting features, not authorized aggregate video views. | IU listing is research-only. Commercial rights and platform redistribution restrictions require review. Accounts and posts present privacy risks; selection and campaign overlap can leak identity. |
| [TalkingData AdTracking](https://www.kaggle.com/c/talkingdata-adtracking-fraud-detection/data) | Whether a mobile advertising click was attributed to an installation. | Click, app, channel, device and encoded identifiers. Attribution is not a video-view fraud label. | Competition terms and commercial rights remain unverified. Encoded identifiers can be sensitive. Post-attribution timestamps leak the outcome. No acquisition. |
| [Italian retweet timeseries](https://zenodo.org/records/2653138) | Retweet timestamps from 2018 used in botnet-pattern research. | Account-level retweet events differ from video aggregate counters. | The landing page did not establish a commercial grant. User-level activity can be identifying. Same campaign and users can leak across splits. |
| [Cashtag piggybacking](https://zenodo.org/records/2686862) | Financial cashtag tweets with account bot classifications. | Text, accounts and financial context, not creator engagement measurements. | Verify license and platform data terms before any use. Sensitive user history and account/campaign overlaps remain significant. |

No dataset directly validates fraudulent video-engagement detection. A rights-reviewed, consented and independently labeled engagement dataset remains a prerequisite for real-world evaluation.
