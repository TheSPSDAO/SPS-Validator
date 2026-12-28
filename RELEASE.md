## v1.7.0: validator input safety fork

This is a [block-hash-breaking update](./README.md#block-hash-breaking). Upgrade and restart all validators to v1.7.0 **before Hive block 113,328,132** (estimated January 11, 2027). Activation is by block height, not clock time. Leave `VALIDATOR_INPUT_SAFETY_TRANSITION_POINT` unset or set it to `113328132` on every mainnet node.

Starting at that block, validator URLs must start with `http://` or `https://`, API URLs are limited to 1,024 characters, and `token_transfer_multi` memos cannot contain NUL. Fill delegation offers with `fulfill_promise` instead of `fulfill_promise_multi`. The validator selection fallback also activates at this height.

The same block also enables these fixes:

- Every validator's vote total is recalculated from its recorded votes, and a validator's total resets to zero when its last vote is removed.
- Delegation offers created by a controller must come from an open source offer with the same token, cannot exceed the source offer's quantity, and may only use the source offer's controllers.
- Controller and borrower Hive accounts are validated before an offer is created or filled.
- Rentals cannot be longer than 2,592,000 blocks (about 90 days). This limit also applies when filling open offers created before the fork.
- `token_transfer_multi` includes transfer-key events in its transaction event log.

## Creating Releases

When master branch is ready to be released:
- Update the `VERSION=` variable in install.sh to `v{version}`.
- Update the VERSION variable in the docker-compose files validator service
- Create a new branch named `release-{version}` from the previous release branch. 
- Create a PR from master to the new branch and review the changes. The tests will run.
- Create a new release on the new branch, the tag should match the `VERSION=` variable you set (`v{version}`)
- Force create/push a new tag, `vlatest`, pointed to the new branch (`git tag -f vlatest v{version}^{}`).
