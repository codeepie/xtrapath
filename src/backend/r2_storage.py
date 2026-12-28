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


def is_paid_r2_configured() -> bool:
    return bool(os.environ.get("R2_PAID_BUCKET", "").strip()) and all(
        os.environ.get(k, "").strip()
        for k in ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")
    )


def upload_paid_bytes_to_r2(
    data: bytes,
    filename: str,
    content_type: str = "application/octet-stream",
    folder: str = "paid",
) -> dict:
    """Upload paid bytes to the private R2 bucket and return only the object key."""
    safe_folder = "".join(c for c in folder if c.isalnum() or c in ("-", "_")) or "paid"
    ext = os.path.splitext(filename or "")[1].lower()[:12]
    key = f"{safe_folder}/{uuid.uuid4().hex}{ext}"

    bucket = os.environ["R2_PAID_BUCKET"].strip()
    client = _get_r2_client()
    client.put_object(
        Bucket=bucket,
        Key=key,
        Body=data,
        ContentType=content_type or "application/octet-stream",
        CacheControl="private, no-store",
    )
    return {"key": key}


def create_paid_download_url(
    key: str,
    expires_seconds: int = 300,
    download_filename: str | None = None,
) -> str:
    """Generate a short-lived presigned URL for a private paid R2 object."""
    bucket = os.environ["R2_PAID_BUCKET"].strip()
    params = {"Bucket": bucket, "Key": key}
    if download_filename:
        safe_name = os.path.basename(download_filename).replace('"', "")
        params["ResponseContentDisposition"] = f'attachment; filename="{safe_name}"'

    client = _get_r2_client()
    return client.generate_presigned_url(
        "get_object",
        Params=params,
        ExpiresIn=expires_seconds,
    )

