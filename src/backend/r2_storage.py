import os
import uuid
from functools import lru_cache


def is_r2_configured() -> bool:
    return all(
        os.environ.get(k, "").strip()
        for k in (
            "R2_ACCOUNT_ID",
            "R2_ACCESS_KEY_ID",
            "R2_SECRET_ACCESS_KEY",
            "R2_BUCKET",
            "R2_PUBLIC_URL",
        )
    )


@lru_cache(maxsize=1)
def _get_r2_client():
    import boto3

    account_id = os.environ["R2_ACCOUNT_ID"].strip()
    return boto3.client(
        "s3",
        endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"].strip(),
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"].strip(),
        region_name="auto",
    )


def upload_bytes_to_r2(
    data: bytes,
    filename: str,
    content_type: str = "application/octet-stream",
    folder: str = "media",
) -> dict:
    """Upload bytes to Cloudflare R2 and return the public CDN URL and object key."""
    safe_folder = "".join(c for c in folder if c.isalnum() or c in ("-", "_")) or "media"
    ext = os.path.splitext(filename or "")[1].lower()[:12]
    key = f"{safe_folder}/{uuid.uuid4().hex}{ext}"

    bucket = os.environ["R2_BUCKET"].strip()
    public_base = os.environ["R2_PUBLIC_URL"].strip().rstrip("/")

    client = _get_r2_client()
    client.put_object(
        Bucket=bucket,
        Key=key,
        Body=data,
        ContentType=content_type or "application/octet-stream",
        CacheControl="public, max-age=31536000, immutable",
    )
    return {"url": f"{public_base}/{key}", "key": key}
