#!/usr/bin/env bash
#
# Deploy the site to S3 and refresh CloudFront.
#
#   ./deploy.sh                  Same as --help
#   ./deploy.sh --help           Show this help and the version that is live
#   ./deploy.sh --dry-run        Only show what would be uploaded... changes nothing
#   ./deploy.sh --deploy         Show what will be uploaded, ask, deploy, wait for CloudFront
#   ./deploy.sh --bump           Bump the version number (3.1.0 -> 3.1.1) and stop
#   ./deploy.sh --bump --deploy  Bump the version number, then deploy
#
# Options:
#   --bump [patch|minor|major|X.Y.Z]
#                 Update the version everywhere it appears (the meta tag, footer
#                 and ?v= values in index.html, and CLAUDE.md). Defaults to patch.
#                 With --dry-run it only shows what the new version would be.
#   --yes, -y     With --deploy, do not ask before uploading
#   --no-wait     With --deploy, do not wait for the CloudFront refresh to finish
#   --help, -h    Show this help and the version that is live
#
# Uses your default AWS CLI credentials (or AWS_PROFILE if set).
# The S3 bucket and CloudFront distribution come from .env.deploy-aws, which is
# not stored in git. Copy .env.deploy-aws.example to create it.
# BUCKET and DISTRIBUTION_ID set in the environment take priority over the file.

set -euo pipefail

ENV_FILE=".env.deploy-aws"

# Only these files are part of the site. Tests, docs and this script are never uploaded.
# Nothing is ever deleted from the bucket.
SITE_FILES=(
  "index.html"
  "script.js"
  "feastDays.js"
  "style.css"
  "manifest.json"
  "favicon.ico"
  "favicon.svg"
  "flatpickr.min.css"
  "flatpickr.min.js"
  "cal-heatmap.css"
  "cal-heatmap.min.js"
  "d3.v7.min.js"
  "popper.js"
  "Tooltip.min.js"
  "images/*"
)

SCRIPT_PATH="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(dirname "$SCRIPT_PATH")"

# Pull the version out of an index.html given on stdin. Newer pages have a
# version meta tag, older ones only have the "v3.0.0" footer.
extract_version() {
  local html found
  html="$(cat)"
  found="$(sed -n 's/.*<meta name="version" content="\([^"]*\)".*/\1/p' <<< "$html" | head -n 1)"
  if [[ -z "$found" ]]; then
    found="$(sed -n 's/.*class="version"[^>]*>v\([^<]*\)<.*/\1/p' <<< "$html" | head -n 1)"
  fi
  echo "$found"
}

read_version() {
  extract_version < index.html
}

# Sets BUCKET and DISTRIBUTION_ID from the environment or .env.deploy-aws.
# Returns 1 if either is missing.
load_settings() {
  local env_bucket="${BUCKET:-}" env_distribution_id="${DISTRIBUTION_ID:-}"
  if [[ -f "$ENV_FILE" ]]; then
    # shellcheck disable=SC1090
    source "$ENV_FILE"
  fi
  BUCKET="${env_bucket:-${BUCKET:-}}"
  DISTRIBUTION_ID="${env_distribution_id:-${DISTRIBUTION_ID:-}}"
  [[ -n "$BUCKET" && -n "$DISTRIBUTION_ID" ]]
}

# Ask CloudFront which version it is serving right now. Prints the version,
# or prints why it could not be checked and returns 1.
fetch_live_version() {
  local domain html found
  if ! load_settings; then
    echo "$ENV_FILE is not set up"; return 1
  fi
  if ! command -v aws >/dev/null || ! command -v curl >/dev/null; then
    echo "needs the aws cli and curl"; return 1
  fi
  # The site's own domain if the distribution has one, otherwise its cloudfront.net name
  domain="$(timeout 15 aws cloudfront get-distribution --id "$DISTRIBUTION_ID" \
    --query '[Distribution.DistributionConfig.Aliases.Items[0], Distribution.DomainName] | [?@ != null] | [0]' \
    --output text 2>/dev/null)" || true
  if [[ -z "$domain" || "$domain" == "None" ]]; then
    echo "could not look up the CloudFront distribution"; return 1
  fi
  if ! html="$(curl -fsSL --max-time 10 "https://$domain/index.html" 2>/dev/null)"; then
    echo "could not reach https://$domain"; return 1
  fi
  found="$(extract_version <<< "$html")"
  if [[ -z "$found" ]]; then
    echo "no version found at https://$domain/index.html"; return 1
  fi
  echo "$found"
}

show_help() {
  sed -n '2,24p' "$SCRIPT_PATH" | sed 's/^# \{0,1\}//'
  echo

  local local_version live_version
  local_version="$(read_version)"
  if ! live_version="$(fetch_live_version)"; then
    echo "Live version (CloudFront): unknown... $live_version"
    echo "Local version:             ${local_version:-unknown}"
  elif [[ "$live_version" == "$local_version" ]]; then
    echo "Live version (CloudFront): $live_version (same as local)"
  else
    echo "Live version (CloudFront): $live_version"
    echo "Local version:             ${local_version:-unknown} (not deployed yet)"
  fi
}

SEMVER='^[0-9]+\.[0-9]+\.[0-9]+$'

DRY_RUN=false
DEPLOY=false
ASSUME_YES=false
WAIT=true
BUMP=""

if [[ $# -eq 0 ]]; then
  show_help
  exit 0
fi

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY_RUN=true ;;
    --deploy)  DEPLOY=true ;;
    --yes|-y)  ASSUME_YES=true ;;
    --no-wait) WAIT=false ;;
    --bump)
      BUMP="patch"
      # The kind of bump (or an exact version) is optional
      if [[ $# -gt 1 && ( "$2" =~ ^(patch|minor|major)$ || "$2" =~ $SEMVER ) ]]; then
        BUMP="$2"
        shift
      fi
      ;;
    --bump=*)
      BUMP="${1#--bump=}"
      if [[ ! ( "$BUMP" =~ ^(patch|minor|major)$ || "$BUMP" =~ $SEMVER ) ]]; then
        echo "--bump must be patch, minor, major or a version like 3.2.0 (got: $BUMP)" >&2
        exit 2
      fi
      ;;
    -h|--help) show_help; exit 0 ;;
    *) echo "Unknown option: $1 (try --help)" >&2; exit 2 ;;
  esac
  shift
done

if $DRY_RUN && $DEPLOY; then
  echo "Use either --dry-run or --deploy, not both." >&2
  exit 2
fi
if ! $DRY_RUN && ! $DEPLOY && [[ -z "$BUMP" ]]; then
  echo "Nothing to do... add --dry-run, --deploy or --bump (try --help)" >&2
  exit 2
fi

# --- Read the current version -------------------------------------------------
VERSION="$(sed -n 's/.*<meta name="version" content="\([^"]*\)".*/\1/p' index.html | head -n 1)"
if [[ -z "$VERSION" ]]; then
  echo "Could not find <meta name=\"version\"> in index.html." >&2
  exit 1
fi

# --- Bump the version -----------------------------------------------------------
if [[ -n "$BUMP" ]]; then
  if [[ "$BUMP" =~ $SEMVER ]]; then
    NEW_VERSION="$BUMP"
  else
    if [[ ! "$VERSION" =~ $SEMVER ]]; then
      echo "Current version \"$VERSION\" is not in X.Y.Z form... use --bump X.Y.Z to set it." >&2
      exit 1
    fi
    IFS=. read -r MAJOR MINOR PATCH <<< "$VERSION"
    case "$BUMP" in
      major) NEW_VERSION="$((MAJOR + 1)).0.0" ;;
      minor) NEW_VERSION="$MAJOR.$((MINOR + 1)).0" ;;
      patch) NEW_VERSION="$MAJOR.$MINOR.$((PATCH + 1))" ;;
    esac
  fi

  if [[ "$NEW_VERSION" == "$VERSION" ]]; then
    echo "Version is already $VERSION." >&2
    exit 1
  fi

  if $DRY_RUN; then
    echo "Would bump version $VERSION -> $NEW_VERSION (dry run... files not changed, list below is for $VERSION)"
  else
    # The meta tag, every ?v= value and the footer in index.html
    sed -i -E \
      -e "s|(<meta name=\"version\" content=\")[^\"]*|\1$NEW_VERSION|" \
      -e "s|\?v=[^\" ]+|?v=$NEW_VERSION|g" \
      -e "s|(id=\"version\"[^>]*>)v[^<]*|\1v$NEW_VERSION|" \
      index.html
    if [[ -f CLAUDE.md ]]; then
      sed -i -E "s|^(- Current version: ).*|\1$NEW_VERSION|" CLAUDE.md
    fi
    if [[ "$(read_version)" != "$NEW_VERSION" ]]; then
      echo "Version bump did not apply to index.html." >&2
      exit 1
    fi
    echo "Bumped version $VERSION -> $NEW_VERSION (index.html, CLAUDE.md)"
    VERSION="$NEW_VERSION"
  fi

  if ! $DRY_RUN && ! $DEPLOY; then
    exit 0
  fi
  echo
fi

# --- Check the version numbers in index.html all agree --------------------------
MISMATCHED="$(grep -oE '\?v=[^" ]+' index.html | sort -u | grep -vx "?v=$VERSION" || true)"
if [[ -n "$MISMATCHED" ]]; then
  echo "index.html is version $VERSION but has these ?v= values:" >&2
  echo "$MISMATCHED" >&2
  echo "Make them all ?v=$VERSION so browsers pick up the new files (or run --bump)." >&2
  exit 1
fi

# --- Make sure every site file is really there ------------------------------------
for f in "${SITE_FILES[@]}"; do
  [[ "$f" == *"*"* ]] && continue
  [[ -f "$f" ]] || { echo "Missing site file: $f" >&2; exit 1; }
done

# --- Load the deploy settings -------------------------------------------------------
command -v aws >/dev/null || { echo "The aws cli is not installed." >&2; exit 1; }

if ! load_settings; then
  echo "BUCKET and DISTRIBUTION_ID are not set." >&2
  echo "Copy $ENV_FILE.example to $ENV_FILE and fill in both values." >&2
  exit 1
fi

if command -v git >/dev/null && [[ -n "$(git status --porcelain 2>/dev/null)" ]]; then
  echo "Note: there are uncommitted changes... deploying the files as they are on disk."
fi

INCLUDES=()
for f in "${SITE_FILES[@]}"; do
  [[ "$f" == "index.html" ]] && continue
  INCLUDES+=(--include "$f")
done

# Everything except index.html... only files that changed are uploaded
sync_assets() {
  aws s3 sync . "s3://$BUCKET" --exclude "*" "${INCLUDES[@]}" --no-progress "$@"
}

# index.html is always uploaded and marked no-cache, so browsers always check
# for a new one (it is what points them at the new ?v= files)
upload_index() {
  aws s3 cp index.html "s3://$BUCKET/index.html" \
    --cache-control "no-cache" --content-type "text/html; charset=utf-8" --no-progress "$@"
}

echo "Deploying version $VERSION to s3://$BUCKET (CloudFront $DISTRIBUTION_ID)"
echo
echo "Files to upload:"
sync_assets --dryrun
upload_index --dryrun
echo

if $DRY_RUN; then
  echo "Dry run only... nothing was changed."
  exit 0
fi

if ! $ASSUME_YES; then
  read -r -p "Upload these files and refresh CloudFront? [y/N] " answer
  [[ "$answer" =~ ^[Yy]$ ]] || { echo "Cancelled."; exit 0; }
fi

sync_assets
upload_index

echo
echo "Refreshing CloudFront..."
INVALIDATION_ID="$(aws cloudfront create-invalidation \
  --distribution-id "$DISTRIBUTION_ID" --paths "/*" \
  --query 'Invalidation.Id' --output text)"
echo "Invalidation $INVALIDATION_ID created."

if $WAIT; then
  echo "Waiting for CloudFront to finish (usually a minute or two)..."
  aws cloudfront wait invalidation-completed \
    --distribution-id "$DISTRIBUTION_ID" --id "$INVALIDATION_ID"
  echo "Done. Version $VERSION is live."
else
  echo "Version $VERSION is uploaded. CloudFront will finish refreshing shortly."
fi
