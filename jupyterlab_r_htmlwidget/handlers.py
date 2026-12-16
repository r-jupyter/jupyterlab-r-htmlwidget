"""Serve the files of htmlwidget dependencies from the kernel's machine.

A widget loads files beyond those its dependencies declare: images and
fonts that its stylesheets refer to, and files that its scripts load
themselves. The view's page needs a server it can ask for any file in a
dependency's directory, and the Jupyter server is the one the browser
reaches wherever it runs.

- ``POST <base_url>r-htmlwidget/directories``, by the user of the page,
  registers a directory: ``{"directory": "<absolute path>", "files":
  [{"path", "hash", "size"}]}``, the dependency's directory and files from
  the manifest that R sent (PROTOCOL.md). The directory is registered only
  if those files have these sizes and hashes, so that a Jupyter server on
  another machine than the kernel, with a directory of the same name, isn't
  used. The answer is ``{"url": "<base_url>r-htmlwidget/files/<token>/"}``.
- ``GET <base_url>r-htmlwidget/files/<token>/<path>`` serves a file of the
  directory. The view's page is sandboxed, with an opaque origin, and has
  no cookies: the token, which can't be guessed, grants access, and the
  answer allows any origin.
"""

from __future__ import annotations

import hashlib
import json
import os
import secrets
from typing import Any

from jupyter_server.auth.decorator import allow_unauthenticated
from jupyter_server.base.handlers import APIHandler, JupyterHandler
from jupyter_server.utils import url_path_join
from tornado import web

NAMESPACE = "r-htmlwidget"


class DirectoryRegistry:
    """The directories registered with this server, by token."""

    def __init__(self) -> None:
        self._roots: dict[str, str] = {}
        self._tokens: dict[str, str] = {}
        # Hashes of the files checked, by path, size and modification time.
        self._hashes: dict[tuple[str, int, int], str] = {}

    def register(self, directory: str) -> str:
        """The token of a directory, a real path, registering it once."""
        token = self._tokens.get(directory)
        if token is None:
            token = secrets.token_urlsafe(32)
            self._tokens[directory] = token
            self._roots[token] = directory
        return token

    def root(self, token: str) -> str | None:
        return self._roots.get(token)

    def file_hash(self, path: str) -> str:
        stat = os.stat(path)
        key = (path, stat.st_size, stat.st_mtime_ns)
        digest = self._hashes.get(key)
        if digest is None:
            sha256 = hashlib.sha256()
            with open(path, "rb") as f:
                for chunk in iter(lambda: f.read(1 << 20), b""):
                    sha256.update(chunk)
            digest = "sha256:" + sha256.hexdigest()
            self._hashes[key] = digest
        return digest


def inside(root: str, path: str) -> bool:
    """Whether path, a real path, is root or inside it."""
    return path == root or path.startswith(root.rstrip(os.sep) + os.sep)


class DirectoriesHandler(APIHandler):
    """Registers a dependency's directory, once its files are checked."""

    def initialize(self, registry: DirectoryRegistry) -> None:
        self.registry = registry

    @web.authenticated
    async def post(self) -> None:
        # Registering a directory lets the page read its files, as the
        # contents API does.
        if not self.authorizer.is_authorized(self, self.current_user, "read", "contents"):
            raise web.HTTPError(403)

        body = self.get_json_body() or {}
        directory = body.get("directory")
        files = body.get("files")

        if not isinstance(directory, str) or not os.path.isabs(directory):
            raise web.HTTPError(400, "directory must be an absolute path")
        if not isinstance(files, list) or not files:
            raise web.HTTPError(400, "files must list at least one file")

        root = os.path.realpath(directory)
        if not os.path.isdir(root):
            raise web.HTTPError(409, "directory not found on this server")

        for file in files:
            self._check_file(root, file)

        token = self.registry.register(root)
        # With its trailing slash, so that the page's URLs resolve inside it.
        url = url_path_join(self.base_url, NAMESPACE, "files", token) + "/"
        self.finish(json.dumps({"url": url}))

    def _check_file(self, root: str, file: Any) -> None:
        if not isinstance(file, dict):
            raise web.HTTPError(400, "each file must be an object")
        path, digest, size = file.get("path"), file.get("hash"), file.get("size")
        if not isinstance(path, str) or not isinstance(digest, str) or not isinstance(size, int):
            raise web.HTTPError(400, "each file must have path, hash and size")
        if os.path.isabs(path):
            raise web.HTTPError(400, "file paths must be relative")

        absolute = os.path.realpath(os.path.join(root, path))
        if not inside(root, absolute) or not os.path.isfile(absolute):
            raise web.HTTPError(409, f"{path} not found in the directory")
        if os.path.getsize(absolute) != size or self.registry.file_hash(absolute) != digest:
            raise web.HTTPError(409, f"{path} differs from the manifest")


class FilesHandler(JupyterHandler, web.StaticFileHandler):
    """Serves the files of a registered directory."""

    def initialize(self, registry: DirectoryRegistry) -> None:  # type: ignore[override]
        self.registry = registry
        web.StaticFileHandler.initialize(self, path="")

    def set_cors_headers(self) -> None:
        # Fonts and fetch() from the view's page, whose origin is opaque, are
        # CORS requests.
        self.set_header("Access-Control-Allow-Origin", "*")
        self.set_header("Cross-Origin-Resource-Policy", "cross-origin")

    @allow_unauthenticated
    async def get(self, token: str, path: str, include_body: bool = True) -> None:  # type: ignore[override]
        root = self.registry.root(token)
        if root is None:
            raise web.HTTPError(404)
        self.root = root
        await web.StaticFileHandler.get(self, path, include_body=include_body)

    @allow_unauthenticated
    async def head(self, token: str, path: str) -> None:  # type: ignore[override]
        await self.get(token, path, include_body=False)

    def validate_absolute_path(self, root: str, absolute_path: str) -> str | None:
        # Real paths, so that a link in the directory doesn't lead out of it.
        real = os.path.realpath(absolute_path)
        if not inside(root, real) or real == root:
            raise web.HTTPError(404)
        if not os.path.isfile(real):
            raise web.HTTPError(404)
        return real


def setup_handlers(web_app: web.Application) -> None:
    registry = DirectoryRegistry()
    base_url = web_app.settings["base_url"]
    web_app.add_handlers(
        ".*$",
        [
            (
                url_path_join(base_url, NAMESPACE, "directories"),
                DirectoriesHandler,
                {"registry": registry},
            ),
            (
                url_path_join(base_url, NAMESPACE, "files", r"([^/]+)", r"(.*)"),
                FilesHandler,
                {"registry": registry},
            ),
        ],
    )
