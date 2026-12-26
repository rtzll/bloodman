default:
    @just --list

build:
    PATH="/opt/homebrew/opt/lld@22/bin:/opt/homebrew/opt/llvm@22/bin:$PATH" blood build . --target wasm32-unknown-unknown --emit cdylib --release --opt=3 -o web/duel.wasm
    chmod 644 web/duel.wasm
    node pack.ts

pack:
    node pack.ts

# Printable ASCII and the punctuation, arrows and symbols in the game UI.
# The subset is checked in so normal builds only need Node.
font:
    uv run --no-project --with fonttools==4.69.1 --with brotli==1.2.1 pyftsubset assets/openmono-kinky-400.woff2 --flavor=woff2 --output-file=assets/openmono-game.woff2 --unicodes=20-7E,B0,B7,D7,2013,2019,201C,201D,2026,2190-2193,2197,25B6

test:
    blood test .
    node test.ts
    node steering-test.ts
    node replay-test.ts
    node protocol-test.ts
    npm run test:session
    node pair-test.ts
    node network-test.ts
    node simulate.ts 32
    node simulate.ts 32 1
    node simulate.ts 32 2
    node simulate.ts 32 3

network seeds="8":
    node network-test.ts {{seeds}}

serve:
    node serve.ts

browser:
    node browser.ts

bench:
    npm run bench

demo:
    node demo.ts

simulate count="256" arena="0":
    node simulate.ts {{count}} {{arena}}

fuzz count="100":
    blood test . -k "generated moves" --fuzz {{count}}

fuzz-pair count="100":
    blood test . -k "generated pair" --fuzz {{count}}

arenas:
    node arenas.ts

# Local Worker with WebSockets. The standalone build stays offline.
online:
    npm run dev

relay:
    npm run check:relay
    npm run test:online
