"""Starts glsim with one test-only compatibility patch.

GenVM v0.4 (and genlayer-js 2.0.0) put the method name under the calldata key "";
glsim 0.30.0 still reads "method". This maps one to the other. It changes no contract or API code.
"""
from glsim import engine, server, tx_decoder
from glsim.__main__ import main

_decode = tx_decoder.decode_calldata_bytes


def decode_v04(raw):
    decoded = _decode(raw)
    if isinstance(decoded, dict) and "" in decoded:
        decoded = {**decoded, "method": decoded[""]}
    return decoded


engine.decode_calldata_bytes = server.decode_calldata_bytes = decode_v04
main()
