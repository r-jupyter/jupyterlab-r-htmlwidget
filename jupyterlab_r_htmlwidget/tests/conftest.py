import pytest

pytest_plugins = ("pytest_jupyter.jupyter_server",)


@pytest.fixture
def jp_server_config(jp_server_config):
    return {
        "ServerApp": {
            "jpserver_extensions": {"jupyterlab_r_htmlwidget": True},
            # As in recent servers' recommended setup: handlers need a user,
            # unless they allow unauthenticated requests.
            "allow_unauthenticated_access": False,
        }
    }
