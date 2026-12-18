import hashlib
import json
import os

import pytest
from tornado.httpclient import HTTPClientError

# No token and no cookie, as from the view's sandboxed page.
ANONYMOUS = {"Authorization": ""}


def manifest_file(directory, path):
    with open(os.path.join(directory, path), "rb") as f:
        content = f.read()
    return {
        "path": path,
        "hash": "sha256:" + hashlib.sha256(content).hexdigest(),
        "size": len(content),
    }


@pytest.fixture
def dependency(tmp_path):
    """A dependency's directory: a declared script and stylesheet, and an
    image that only the stylesheet refers to."""
    directory = tmp_path / "leaflet-1.3.1"
    (directory / "images").mkdir(parents=True)
    (directory / "leaflet.js").write_text("window.L = {};")
    (directory / "leaflet.css").write_text(".icon { background: url(images/marker.png); }")
    (directory / "images" / "marker.png").write_bytes(b"\x89PNG fake")
    (tmp_path / "secret.txt").write_text("not for the page")
    return str(directory)


async def register(jp_fetch, directory, files, all_files=True, **kwargs):
    response = await jp_fetch(
        "r-htmlwidget",
        "directories",
        method="POST",
        body=json.dumps({"directory": directory, "all_files": all_files, "files": files}),
        **kwargs,
    )
    return json.loads(response.body)["url"]


async def fetch_file(http_server_client, url, **kwargs):
    return await http_server_client.fetch(url, headers=ANONYMOUS, **kwargs)


async def test_serves_declared_and_undeclared_files(
    jp_fetch, http_server_client, jp_base_url, dependency
):
    files = [manifest_file(dependency, p) for p in ["leaflet.js", "leaflet.css"]]
    url = await register(jp_fetch, dependency, files)
    assert url.startswith(jp_base_url + "r-htmlwidget/files/")
    assert url.endswith("/")

    script = await fetch_file(http_server_client, url + "leaflet.js")
    assert script.body == b"window.L = {};"
    assert script.headers["Access-Control-Allow-Origin"] == "*"

    image = await fetch_file(http_server_client, url + "images/marker.png")
    assert image.body == b"\x89PNG fake"


async def test_without_all_files_only_declared_files(jp_fetch, http_server_client, dependency):
    # As htmlwidgets' bindings, plotly.js or DT's core: only the files the
    # dependency declares are its own.
    files = [manifest_file(dependency, p) for p in ["leaflet.js", "leaflet.css"]]
    url = await register(jp_fetch, dependency, files, all_files=False)

    script = await fetch_file(http_server_client, url + "leaflet.js")
    assert script.body == b"window.L = {};"

    with pytest.raises(HTTPClientError) as e:
        await fetch_file(http_server_client, url + "images/marker.png")
    assert e.value.code == 404


async def test_dependencies_sharing_a_directory(jp_fetch, http_server_client, dependency):
    # As the bindings of a package's widgets, in its htmlwidgets directory.
    script = await register(
        jp_fetch, dependency, [manifest_file(dependency, "leaflet.js")], all_files=False
    )
    stylesheet = await register(
        jp_fetch, dependency, [manifest_file(dependency, "leaflet.css")], all_files=False
    )
    assert script != stylesheet

    with pytest.raises(HTTPClientError) as e:
        await fetch_file(http_server_client, script + "leaflet.css")
    assert e.value.code == 404
    response = await fetch_file(http_server_client, stylesheet + "leaflet.css")
    assert response.code == 200


async def test_same_directory_same_url(jp_fetch, dependency):
    files = [manifest_file(dependency, "leaflet.js")]
    assert await register(jp_fetch, dependency, files) == await register(
        jp_fetch, dependency, files
    )


async def test_files_stay_inside_the_directory(jp_fetch, http_server_client, dependency, tmp_path):
    os.symlink(tmp_path / "secret.txt", os.path.join(dependency, "link.txt"))
    url = await register(jp_fetch, dependency, [manifest_file(dependency, "leaflet.js")])

    for path in ["../secret.txt", "%2E%2E/secret.txt", "link.txt", "", "images", "missing.js"]:
        with pytest.raises(HTTPClientError) as e:
            await fetch_file(http_server_client, url + path)
        # "../" is resolved before the request is sent, and refused by
        # another handler; "%2E%2E/" reaches this one.
        assert e.value.code in (403, 404), path


async def test_unknown_token(http_server_client, jp_base_url):
    with pytest.raises(HTTPClientError) as e:
        await fetch_file(http_server_client, jp_base_url + "r-htmlwidget/files/nope/leaflet.js")
    assert e.value.code == 404


async def test_registering_needs_a_user(jp_fetch, dependency):
    with pytest.raises(HTTPClientError) as e:
        await register(
            jp_fetch, dependency, [manifest_file(dependency, "leaflet.js")], headers=ANONYMOUS
        )
    assert e.value.code == 403


async def test_files_must_match_the_manifest(jp_fetch, dependency):
    # As from a kernel on another machine, whose directory of the same name
    # holds other files.
    changed = manifest_file(dependency, "leaflet.js")
    changed["hash"] = "sha256:" + "0" * 64
    resized = manifest_file(dependency, "leaflet.js")
    resized["size"] += 1
    outside = {**manifest_file(dependency, "leaflet.js"), "path": "../secret.txt"}

    for files in [[changed], [resized], [outside]]:
        with pytest.raises(HTTPClientError) as e:
            await register(jp_fetch, dependency, files)
        assert e.value.code == 409


async def test_directory_must_exist(jp_fetch, dependency):
    files = [manifest_file(dependency, "leaflet.js")]
    with pytest.raises(HTTPClientError) as e:
        await register(jp_fetch, dependency + "-missing", files)
    assert e.value.code == 409


@pytest.mark.parametrize(
    "body",
    [
        {"directory": "relative/path", "files": [{"path": "a.js", "hash": "x", "size": 1}]},
        {
            "directory": "/tmp",
            "all_files": "yes",
            "files": [{"path": "a.js", "hash": "x", "size": 1}],
        },
        {"directory": "/tmp", "all_files": True, "files": []},
        {"directory": "/tmp", "all_files": True, "files": [{"path": "a.js"}]},
        {
            "directory": "/tmp",
            "all_files": True,
            "files": [{"path": "/etc/passwd", "hash": "x", "size": 1}],
        },
    ],
)
async def test_invalid_requests(jp_fetch, body):
    with pytest.raises(HTTPClientError) as e:
        await jp_fetch("r-htmlwidget", "directories", method="POST", body=json.dumps(body))
    assert e.value.code == 400
