#!/usr/bin/env zsh
# Set Assay's keys in .env without echoing them or leaving them in shell history.
# Usage: scripts/set-keys.sh        all keys (re-run any time; existing values are replaced)
#        scripts/set-keys.sh groq   only the Groq key; sets LLM_MODEL=groq/openai/gpt-oss-120b
set -euo pipefail
ENV_FILE="${0:A:h:h}/.env"
touch "$ENV_FILE" && chmod 600 "$ENV_FILE"

set_var() {  # set_var NAME VALUE: replace or append NAME=VALUE in .env
  local name=$1 value=$2 tmp
  tmp=$(mktemp)
  grep -v "^${name}=" "$ENV_FILE" > "$tmp" || true
  print -r -- "${name}=${value}" >> "$tmp"
  mv "$tmp" "$ENV_FILE" && chmod 600 "$ENV_FILE"
}

if [[ "${1:-}" == "groq" ]]; then  # demo path: free Groq key, model preset
  set_var LLM_MODEL "groq/openai/gpt-oss-120b"
  read -rs "llmkey?Groq API key from console.groq.com/keys (input hidden): "; print
  [[ -n "$llmkey" ]] && set_var LLM_API_KEY "$llmkey"
  unset llmkey
  print "LLM_MODEL=groq/openai/gpt-oss-120b and LLM_API_KEY saved to $ENV_FILE"
  exit 0
fi

read -rs "crust?Crustdata API key (input hidden, Enter to skip): "; print
[[ -n "$crust" ]] && set_var CRUSTDATA_API_KEY "$crust"
read -r "model?Server default LLM model, LiteLLM format, e.g. openai/gpt-4o-mini (Enter to skip): "
[[ -n "$model" ]] && set_var LLM_MODEL "$model"
read -rs "llmkey?LLM API key for that model (input hidden, Enter to skip): "; print
[[ -n "$llmkey" ]] && set_var LLM_API_KEY "$llmkey"
unset crust llmkey

print "Saved to $ENV_FILE (mode 600, git-ignored). Variables set:"
sed -E 's/=.*/=<set>/' "$ENV_FILE"

# Free check: GET /account/credits costs no credits.
key=$(grep '^CRUSTDATA_API_KEY=' "$ENV_FILE" | cut -d= -f2- || true)
if [[ -n "$key" ]]; then
  code=$(curl -s -o /dev/null -w '%{http_code}' https://api.crustdata.com/account/credits \
    -H "authorization: Bearer $key" -H 'x-api-version: 2025-11-01')
  print "Crustdata key check: HTTP $code (200 means it works)"
fi
unset key
