import hashlib
import pathlib
import urllib.request

URL = 'https://zenodo.org/records/3477932/files/semantic_features.csv'
SHA256 = 'a8554c29154d144bae063da38259e80d7f3bd7777ab70842cd9e614ef6240730'
TARGET = pathlib.Path(__file__).parent / 'data/raw/semantic_features.csv'


def main():
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    if TARGET.exists():
        raise SystemExit('File exists. Verify it rather than overwriting it.')
    request = urllib.request.Request(URL, headers={'User-Agent': 'CLIPX-research/1.0'})
    with urllib.request.urlopen(request, timeout=60) as response:
        data = response.read(6_000_001)
    if len(data) > 6_000_000 or hashlib.sha256(data).hexdigest() != SHA256:
        raise ValueError('Download size or checksum mismatch')
    TARGET.write_bytes(data)
    print('Saved verified file:', TARGET)


if __name__ == '__main__':
    main()
