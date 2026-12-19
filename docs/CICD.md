# Continuous integration and deployment

## CI

[ci.yml](../.github/workflows/ci.yml) runs on pull requests and pushes to `main`. The Python 3.11 job installs `api/requirements-ci.txt`, runs Ruff and runs the unit and chaos suites with provider calls mocked. The web job uses Node LTS to run `npm ci`, ESLint, TypeScript checks and the Next.js production build. The secrets job scans the full Git history with gitleaks. Check all three jobs before merging.

## Deployment

[deploy.yml](../.github/workflows/deploy.yml) runs on pushes to `main` and can be run manually from `main` in GitHub Actions. It skips the job until the `ACR_NAME` repository variable is set. [INFRA.md](INFRA.md#bootstrap-azure-container-apps) covers the one-time Azure resources and GitHub configuration.

The job exchanges a GitHub OIDC token for Azure credentials and builds both Linux AMD64 images. The web image embeds the current API ingress URL as `NEXT_PUBLIC_API_URL`. Both images are tagged with the commit SHA, workflow run ID and attempt, then pushed to ACR before the app images are updated. Container Apps pulls the images with its own managed identity and supplies the API secrets from its configuration.

The final step waits for both new revisions to become ready before requesting the API's `/health` over HTTPS. It retries until it gets exactly HTTP 200 and fails the job if it exhausts its attempts. Deployments run one at a time.
