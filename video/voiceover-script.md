# Worknoon Refunds — voiceover script

Record this while watching `video/worknoon-refunds-demo.mp4`. The timings are
approximate; speak naturally and pause the video if you need more time. Target
length: 55–65 seconds.

| Time | Narration |
|---|---|
| 0:00 | Hi, I'm Omole David. This is Worknoon Refunds — a policy-first refund system with an AI explanation layer. |
| 0:05 | It runs as two containers with Docker Compose: the React frontend on 4173, and the Express API on 8000. |
| 0:09 | The customer flow starts here. I'll use a one-click demo: a damaged pair of headphones, three days old and under five hundred dollars. |
| 0:15 | The policy engine approves it under P4. The AI's classification is checked against the engine, but the engine is the decision-maker. |
| 0:16 | A final-sale item is denied under P1, even though the customer reports damage. |
| 0:21 | A nine-hundred-dollar TV is automatically escalated, because refunds above five hundred dollars need a human. |
| 0:25 | This message tries to override the policy. The injection guard flags it, skips the LLM call, and escalates it with an audit entry. |
| 0:31 | In the support dashboard, every request keeps its decision, rules, AI output, and full audit trail. |
| 0:36 | I'll open the escalated TV request and record a human decision. The reviewer note and original system decision are stored separately. |
| 0:40 | After approval, the dashboard updates, and a HUMAN REVIEW entry is appended to the audit trail. |
| 0:46 | Back in the customer case log, the same request is now Approved, with the human reviewer and note visible. |
| 0:51 | Architecturally, React talks to Express. The deterministic policy engine applies P1 through P8; the LLM only classifies and explains; SQLite stores the state and audit trail. Any AI conflict or uncertainty becomes Escalated — the policy engine always wins. |
