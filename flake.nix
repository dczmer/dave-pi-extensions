{
  description = "Nix devShell for dave-pi-extensions package";
  inputs = {
    flake-utils.url = "github:numtide/flake-utils";
  };
  outputs =
    {
      nixpkgs,
      flake-utils,
      ...
    }:
    flake-utils.lib.eachDefaultSystem (
      system:
      let
        pkgs = import nixpkgs {
          inherit system;
          config.allowUnfree = true;
        };
        python = pkgs.python3;
        # Latest spec-kit from upstream (nixpkgs is on 1.1.0, upstream on 1.4.5)
        spec-kit = pkgs.python3Packages.buildPythonApplication rec {
          pname = "spec-kit";
          version = "1.4.5";
          src = pkgs.fetchFromGitHub {
            owner = "github";
            repo = "spec-kit";
            tag = "v${version}";
            hash = "sha256-q1ffeAfkPWttwftD32rse+0CXMA2vHYvpxz6aenqSqM=";
          };
          pyproject = true;
          build-system = with pkgs.python3Packages; [ hatchling ];
          dependencies = with pkgs.python3Packages; [
            click
            json5
            lark
            mcp
            packaging
            pathspec
            platformdirs
            pydantic
            pyyaml
            readchar
            rich
            typer
          ];
          meta = with pkgs.lib; {
            description = "Bootstrap your projects for Spec-Driven Development (SDD)";
            homepage = "https://github.com/github/spec-kit";
            license = licenses.mit;
            mainProgram = "specify";
          };
        };
      in
      {
        devShells = {
          default = pkgs.mkShell {
            buildInputs = [
              # extra tools for the devShell go here
              pkgs.perl
              python
              pkgs.uv
              pkgs.fd
              pkgs.nodejs
              spec-kit
            ];
            shellHook = ''
              # Pin uv to the devShell's python; never download managed pythons
              export UV_PYTHON="${python}/bin/python3"
              export UV_PYTHON_PREFERENCE="only-system"
            '';
          };
        };
      }
    );
}
