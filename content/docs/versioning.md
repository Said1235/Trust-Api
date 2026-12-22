# Versioning

The version is in the path: `/v1`.

Compatible changes can ship within `v1`: new endpoints, new optional request fields, new response fields, new error codes. Ignore fields you do not know.

Breaking changes need `/v2`: removing or renaming fields, changing a type, meaning or status code, or requiring something new.

A deprecated version keeps working for at least 90 days after the notice. SDK or runtime upgrades inside the server do not change the API version.

The policy version (`RG-POLICY-1`) belongs to the contract and is reported separately.
