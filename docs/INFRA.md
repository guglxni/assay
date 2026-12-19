# INFRA: running Assay and hosting SearXNG on Azure

## Local

- Backend: `cd api && fastapi dev app/main.py` on port 8000.
- Frontend: `cd web && npm run dev` on port 3000, with `NEXT_PUBLIC_API_URL=http://localhost:8000`.
- Database: `assay.db` in `api/`, WAL mode (`PRAGMA journal_mode=WAL;` on connect).
- Signing key: generated on first run to `ASSAY_SIGNING_KEY_PATH` (default `~/.assay/ed25519.key`), never committed.

Run the demo from the laptop, not a deployment. It avoids network surprises at the front screen.

## SearXNG on Azure (optional fallback)

Use it only if Crustdata web search credits run low or you want an independent second search. It takes about 15 minutes. Replace names in angle brackets.

### Option A: one small VM with Docker (simplest to debug)

```bash
az login
az group create --name assay-rg --location centralindia
az vm create --resource-group assay-rg --name searxng-vm \
  --image Ubuntu2204 --size Standard_B1s \
  --admin-username azureuser --generate-ssh-keys
az vm open-port --resource-group assay-rg --name searxng-vm --port 8888
IP=$(az vm show -d -g assay-rg -n searxng-vm --query publicIps -o tsv)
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
- Do not expose the instance longer than needed. Delete it after the event: `az group delete --name assay-rg --yes --no-wait`.
- Set `SEARXNG_URL=http://<IP>:8888` in the backend env.

## Environment file (api/.env, not committed)

```
CRUSTDATA_API_KEY=
ANTHROPIC_API_KEY=
ASSAY_LLM_MODEL=
SEARXNG_URL=
ASSAY_DB_PATH=assay.db
ASSAY_SIGNING_KEY_PATH=~/.assay/ed25519.key
ASSAY_FRESHNESS_DAYS=90
ASSAY_FAULTS=
```
