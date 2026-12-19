# Running Assay locally and on Azure

## Local

- Backend: `cd api && fastapi dev app/main.py` on port 8000.
- Frontend: `cd web && npm run dev` on port 3000, with `NEXT_PUBLIC_API_URL=http://localhost:8000`.
- Database: `assay.db` in `api/`, WAL mode (`PRAGMA journal_mode=WAL;` on connect).
- Signing key: generated on first run to `ASSAY_SIGNING_KEY_PATH` (default `~/.assay/ed25519.key`), never committed.

To smoke test the local container images, run from the repository root. In a second terminal, `curl -fsS http://127.0.0.1:8000/health` should return `{"ok":true}`.

```bash
docker build --tag assay-api:local api
docker build --tag assay-web:local --build-arg NEXT_PUBLIC_API_URL=http://127.0.0.1:8000 web
docker run --rm -e ASSAY_OFFLINE=1 -p 127.0.0.1:8000:8000 assay-api:local
```

## Bootstrap Azure Container Apps

Run the following blocks in order from the repository root in Bash. Use a machine with Azure CLI and a running Docker daemon. Sign in as an Azure user who can create resources and role assignments. Choose a globally unique alphanumeric ACR name.

### Create the registry and Container Apps environment

```bash
AZURE_SUBSCRIPTION_ID='<subscription-id>'
AZURE_RG='assay-rg'
ACR_NAME='<unique-acr-name>'
ACA_ENV='assay-env'
LOCATION='centralindia'

az login
az account set --subscription "$AZURE_SUBSCRIPTION_ID"
az extension add --name containerapp --upgrade
for provider in Microsoft.App Microsoft.ContainerRegistry Microsoft.ManagedIdentity Microsoft.OperationalInsights; do
  az provider register --namespace "$provider" --wait
done

az group create --name "$AZURE_RG" --location "$LOCATION" --output none
ACR_ID=$(az acr create --name "$ACR_NAME" --resource-group "$AZURE_RG" \
  --location "$LOCATION" --sku Basic --role-assignment-mode rbac --admin-enabled false \
  --query id --output tsv)
ACR_SERVER=$(az acr show --name "$ACR_NAME" --resource-group "$AZURE_RG" --query loginServer --output tsv)
az acr config authentication-as-arm update --registry "$ACR_NAME" --status enabled --output none
az containerapp env create --name "$ACA_ENV" --resource-group "$AZURE_RG" \
  --location "$LOCATION" --output none
```

### Create the image pull identity and deploy the two apps

Both apps use the same pull-only identity. The signed-in operator also needs `AcrPush` on the registry for the initial images.

```bash
PULL_ID=$(az identity create --name assay-image-pull --resource-group "$AZURE_RG" \
  --location "$LOCATION" --query id --output tsv)
PULL_PRINCIPAL=$(az identity show --ids "$PULL_ID" --query principalId --output tsv)
OPERATOR_ID=$(az ad signed-in-user show --query id --output tsv)
az role assignment create --assignee-object-id "$PULL_PRINCIPAL" --assignee-principal-type ServicePrincipal \
  --role AcrPull --scope "$ACR_ID" --output none
az role assignment create --assignee-object-id "$OPERATOR_ID" --assignee-principal-type User \
  --role AcrPush --scope "$ACR_ID" --output none

az acr login --name "$ACR_NAME"
docker build --platform linux/amd64 --tag "$ACR_SERVER/assay-api:bootstrap" api
docker push "$ACR_SERVER/assay-api:bootstrap"

API_HOST=$(az containerapp create --name assay-api --resource-group "$AZURE_RG" \
  --environment "$ACA_ENV" --image "$ACR_SERVER/assay-api:bootstrap" \
  --user-assigned "$PULL_ID" --registry-identity "$PULL_ID" --registry-server "$ACR_SERVER" \
  --ingress external --target-port 8000 --revisions-mode single \
  --cpu 1 --memory 2Gi --min-replicas 1 --max-replicas 1 \
  --query properties.configuration.ingress.fqdn --output tsv)

docker build --platform linux/amd64 --tag "$ACR_SERVER/assay-web:bootstrap" \
  --build-arg "NEXT_PUBLIC_API_URL=https://$API_HOST" web
docker push "$ACR_SERVER/assay-web:bootstrap"

WEB_HOST=$(az containerapp create --name assay-web --resource-group "$AZURE_RG" \
  --environment "$ACA_ENV" --image "$ACR_SERVER/assay-web:bootstrap" \
  --user-assigned "$PULL_ID" --registry-identity "$PULL_ID" --registry-server "$ACR_SERVER" \
  --ingress external --target-port 3000 --revisions-mode single \
  --cpu 0.5 --memory 1Gi --min-replicas 1 \
  --query properties.configuration.ingress.fqdn --output tsv)
```

If a pull or push is denied right after the role assignments, give Azure RBAC time to propagate and retry that operation. Both apps expose HTTPS through Azure ingress. The API uses one replica for SQLite and its in-process worker. The ledger and signing key use the replica's ephemeral filesystem, so redeploying or replacing the replica loses its state. Use synthetic demo submissions on this deployment. [Container Apps image pulls with managed identity](https://learn.microsoft.com/azure/container-apps/managed-identity-image-pull)

### Set API secrets and the web origin

If users will supply all LLM keys in the web UI, omit the two LLM prompts, secret values, and `secretref` entries. Run the secret commands with shell tracing disabled.

```bash
read -r -s -p 'Crustdata API key: ' CRUSTDATA_API_KEY
printf '\n'
read -r -p 'Default LiteLLM model (provider/model): ' LLM_MODEL
read -r -s -p 'Default LLM API key: ' LLM_API_KEY
printf '\n'

az containerapp secret set --name assay-api --resource-group "$AZURE_RG" --output none \
  --secrets "crustdata-api-key=$CRUSTDATA_API_KEY" "llm-model=$LLM_MODEL" "llm-api-key=$LLM_API_KEY"
unset CRUSTDATA_API_KEY LLM_MODEL LLM_API_KEY

az containerapp update --name assay-api --resource-group "$AZURE_RG" --output none \
  --set-env-vars CRUSTDATA_API_KEY=secretref:crustdata-api-key \
    LLM_MODEL=secretref:llm-model LLM_API_KEY=secretref:llm-api-key \
    "ASSAY_CORS_ORIGINS=https://$WEB_HOST"

curl --fail --retry 6 --retry-all-errors --max-time 10 "https://$API_HOST/health"
printf '\nWeb URL https://%s\n' "$WEB_HOST"
```

### Enable GitHub OIDC deployment

Create a second identity for the workflow. Its federated credential matches `main` in `guglxni/assay`. Set `GITHUB_REPO` to the corresponding owner and repository if deploying a fork. [Azure login with GitHub OIDC](https://learn.microsoft.com/azure/developer/github/connect-from-azure-openid-connect)

```bash
GITHUB_REPO='guglxni/assay'
DEPLOY_ID=$(az identity create --name assay-github-deploy --resource-group "$AZURE_RG" \
  --location "$LOCATION" --query id --output tsv)
DEPLOY_PRINCIPAL=$(az identity show --ids "$DEPLOY_ID" --query principalId --output tsv)
az identity federated-credential create --name github-main --identity-name assay-github-deploy \
  --resource-group "$AZURE_RG" --issuer https://token.actions.githubusercontent.com \
  --subject "repo:$GITHUB_REPO:ref:refs/heads/main" --audiences api://AzureADTokenExchange --output none

for role in AcrPush Reader; do
  az role assignment create --assignee-object-id "$DEPLOY_PRINCIPAL" --assignee-principal-type ServicePrincipal \
    --role "$role" --scope "$ACR_ID" --output none
done
for app in assay-api assay-web; do
  APP_ID=$(az containerapp show --name "$app" --resource-group "$AZURE_RG" --query id --output tsv)
  az role assignment create --assignee-object-id "$DEPLOY_PRINCIPAL" --assignee-principal-type ServicePrincipal \
    --role 'Container Apps Contributor' --scope "$APP_ID" --output none
done

az identity show --ids "$DEPLOY_ID" \
  --query '{AZURE_CLIENT_ID:clientId,AZURE_TENANT_ID:tenantId}' --output json
printf 'AZURE_SUBSCRIPTION_ID=%s\nAZURE_RG=%s\nACR_NAME=%s\n' "$AZURE_SUBSCRIPTION_ID" "$AZURE_RG" "$ACR_NAME"
```

In GitHub under **Settings > Secrets and variables > Actions**, add repository secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, and `AZURE_SUBSCRIPTION_ID`. Add repository variables `AZURE_RG` and `ACR_NAME`, setting `ACR_NAME` last to enable deployments. The `Reader` role lets the workflow resolve the ACR login server. The application secrets stay in Azure Container Apps.

## Live deployment

- Web: https://assay-web.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io
- API: https://assay-api.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io (health at /health, docs at /docs)
- Resource group assay-rg, Container Apps environment assay-env, registry in centralindia. GitHub OIDC deploys on every push to main (repository variables AZURE_RG, ACR_NAME; secrets AZURE_CLIENT_ID, AZURE_TENANT_ID, AZURE_SUBSCRIPTION_ID).
- First deploy built images with az acr build (no local Docker).

## SearXNG on Azure (optional fallback)

Use it only if Crustdata web search credits run low or you want an independent second search. It takes about 15 minutes. Replace names in angle brackets.

### Option A: one small VM with Docker (simplest to debug)

```bash
az login
az group create --name assay-search-rg --location centralindia
az vm create --resource-group assay-search-rg --name searxng-vm \
  --image Ubuntu2204 --size Standard_B1s \
  --admin-username azureuser --generate-ssh-keys
az vm open-port --resource-group assay-search-rg --name searxng-vm --port 8888
IP=$(az vm show -d -g assay-search-rg -n searxng-vm --query publicIps -o tsv)
ssh azureuser@$IP
```

On the VM:

```bash
sudo apt-get update && sudo apt-get install -y docker.io
mkdir -p ~/searxng/config ~/searxng/data && cd ~/searxng
sudo docker run --name searxng -d -p 8888:8080 \
  -v "$PWD/config/:/etc/searxng/" -v "$PWD/data/:/var/cache/searxng/" \
  docker.io/searxng/searxng:latest
```

The container writes a default `config/settings.yml` on first start. Edit it, then restart:

```yaml
server:
  secret_key: "<output of: openssl rand -hex 32>"   # confirm the key name on docs.searxng.org server settings
search:
  formats:
    - html
    - json
```

```bash
sudo docker restart searxng
curl "http://$IP:8888/search?q=crustdata&format=json" | head -c 400
```

A 403 means JSON is not enabled. Commands and the container layout follow the SearXNG docs (https://docs.searxng.org/admin/installation-docker.html) and the search API page (https://docs.searxng.org/dev/search_api.html). The older searxng/searxng-docker repo is archived.

### Option B: Azure Container Instances

Possible, but the settings file needs an Azure Files mount, which takes longer to get right than the VM. Use the VM today.

### Limits to say out loud

- Upstream engines throttle cloud IPs, so SearXNG can return few or no results. Assay treats an empty result as unverifiable, never as evidence.
- Delete the dedicated SearXNG resource group after the event with `az group delete --name assay-search-rg --yes --no-wait`.
- Set `SEARXNG_URL=http://<IP>:8888` in the backend env.

## Environment file (api/.env, not committed)

```
CRUSTDATA_API_KEY=
LLM_MODEL=
LLM_API_KEY=
SEARXNG_URL=
ASSAY_DB_PATH=assay.db
ASSAY_SIGNING_KEY_PATH=~/.assay/ed25519.key
ASSAY_FRESHNESS_DAYS=90
ASSAY_FAULTS=
```
