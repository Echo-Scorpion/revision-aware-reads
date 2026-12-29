# Security policy

Report a suspected data disclosure, access isolation failure or other vulnerability through [GitHub's private reporting form](https://github.com/Echo-Scorpion/revision-aware-reads/security/advisories/new). Sign in and use **Report a vulnerability** in the repository's security area. If the form is unavailable, open a public issue asking only for a private reporting channel. Withhold the details until you have one.

Include the affected commit, browser and React versions, which reader was active, the smallest synthetic reproduction and what crossed the expected boundary. Exclude real records, credentials, production URLs and identifying logs. Keep sensitive details out of public issues, pull requests and attachments.

The current evaluation target is `main`. There are no released versions or maintained release branches. The library relies on server-side authorization and accurate response metadata. Access epochs must be opaque labels without credentials. Host applications must provide safe error messages and revoke access promptly.
