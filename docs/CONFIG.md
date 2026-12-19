# CONFIG: guidelines.yaml and rates.yaml templates

Write these two files in `api/` today. Values are ILLUSTRATIVE design choices for the demo, not market rates.

```yaml
# guidelines.yaml
version: "2026-12-19.1"
tolerance:
  headcount: 0.20        # relative
  office_count: 0
  founded_year: 1        # years
freshness_days: 90
source_weights:
  gleif: 0.95            # legal name and registered address only
  crustdata: 0.90
  company_site: 0.75
  web_safe: 0.60
  broker: 0.0
state_thresholds:
  min_confidence: 0.7
  weak_below: 0.5
decision:
  quote_min_score: 0.8   # materiality-weighted S_m
  decline_below_score: 0.5
  authority_max_lives: 1000
  excluded_industries: ["mining"]   # example only
```

```yaml
# rates.yaml  (ILLUSTRATIVE, made up for the demo)
version: "illustrative-2026-12-19"
currency: INR
base_rate_per_life:
  "300000": 6000         # sum insured Rs 3 lakh
  "500000": 8500         # sum insured Rs 5 lakh
industry_factor:
  logistics: 1.15
  it_services: 0.95
  manufacturing: 1.10
  default: 1.00
metro_cities: ["Mumbai", "Delhi", "Bengaluru", "Chennai", "Kolkata", "Hyderabad", "Pune"]
metro_uplift: 0.10
size_band:
  - {max_lives: 49, factor: 1.10}
  - {max_lives: 499, factor: 1.00}
  - {max_lives: 100000, factor: 0.92}
uncertainty_loading_per_fact: 0.05
uncertainty_loading_cap: 0.15
expense_loading: 0.15
round_to: 100
```
