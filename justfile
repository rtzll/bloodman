default:
    @just --list

build:
    PATH="/opt/homebrew/opt/lld@22/bin:/opt/homebrew/opt/llvm@22/bin:$PATH" blood build . --target wasm32-unknown-unknown --emit cdylib --release --opt=3 -o web/duel.wasm
    chmod 644 web/duel.wasm
    node pack.mjs

pack:
    node pack.mjs

test:
    blood test .
    node test.mjs
    node simulate.mjs 32
    node simulate.mjs 32 1
    node simulate.mjs 32 2
    node simulate.mjs 32 3

serve:
    node serve.mjs

browser:
    node browser.mjs

demo:
    node demo.mjs

simulate count="256" arena="0":
    node simulate.mjs {{count}} {{arena}}

fuzz count="100":
    blood test . -k "generated moves" --fuzz {{count}}

arenas:
    node arenas.mjs
