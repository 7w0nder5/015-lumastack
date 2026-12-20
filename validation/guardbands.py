"""Test a 2 × 2 design experiment on fresh, paired thickness perturbations."""
import argparse
from importlib.metadata import version
import json
import tempfile
from pathlib import Path

import numpy as np
from scipy.stats import binomtest

from process import EdgeBands, deviations, load
from reference import EX, cli, check, dump, peaks

CONFIGS = {
    "outer": ("edge", "drift"),
    "outerWide": ("edge", "guardbands"),
    "all": ("edge-all", "drift"),
    "allWide": ("edge-all", "guardbands")
}


def design():
    base = load(EX / "edge.json")
    coarse, internal, dense = (EdgeBands(base, n) for n in [1, 8, 32])
    offsets = np.linspace(-.01, .01, 41)
    designs, vectors = {}, {}
    for key, (project, search) in CONFIGS.items():
        path, cfg = EX / (project+".json"), EX / (search+".json")
        start = load(path)
        assert all(start[k] == base[k] for k in ("incident", "substrate", "layers", "goals", "sweep", "materials"))
        report = json.loads(cli("design", path, cfg))
        final = report["project"]
        assert final["goals"] == base["goals"] and final["variables"] == start["variables"]
        assert [r["offset"] for r in report["scenarios"]] == [0, -.01, .01]
        d = np.array([film["thicknessNm"] for film in final["layers"]])
        vectors[key] = d
        check("nominalOriginalGrid", coarse.margins(d)[0], [r["margin"] for r in report["after"]["rows"]])
        for scenario in report["scenarios"]:
            margins = internal.margins(d*(1+scenario["offset"]))[0]
            check("driftMargin", margins.min(), scenario["worst"]["margin"])
        margins = dense.margins(d)[0]
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / "review.json"
            file.write_text(json.dumps(final), encoding="utf8")
            bands = json.loads(cli("review", file, 32, 0))["bands"]
        for js_band, reference in zip(bands, np.split(margins, 2)):
            check("denseNominal", reference, [r["margin"] for r in js_band["rows"]])
        drift = dense.evaluate(d[None, :]*(1+offsets[:, None]))
        designs[key] = dict(project=project, search=search, variables=len(final["variables"]),
                            valuesNm=report["solution"]["valuesNm"], goalReserves=report["goalReserves"],
                            evaluations=report["evaluations"], rounds=len(report["rounds"]),
                            passMinT=float(.80+margins[:833].min()), stopMaxT=float(.03-margins[833:].min()),
                            nominalMargin=float(margins.min()), limitingNm=float(dense.nm[margins.argmin()]),
                            driftPasses=int((drift>=0).sum()), worstDriftMargin=float(drift.min()))
        print("Locked design", key, designs[key]["nominalMargin"], flush=True)
    assert np.allclose(
        vectors["outer"], [layer["thicknessNm"] for layer in load(EX / "edge-drift.json")["layers"]], atol=1e-7, rtol=0)
    return designs, vectors, dense


def evaluate(dense, stacks):
    minimum, coarse, bands = [], [], []
    # The base grid is a nested subset in each band, including both endpoints.
    groups = np.split(np.arange(len(dense.nm)), 2)
    subset = np.concatenate([g[::32] for g in groups])
    assert len(subset) == 54
    for i in range(0, len(stacks), 48):
        m = dense.margins(stacks[i:i+48])
        minimum.append(m.min(axis=1))
        coarse.append(m[:, subset].min(axis=1))
        bands.append(np.stack([m[:, g].min(axis=1) for g in groups], axis=1))
    m, c, b = np.concatenate(minimum), np.concatenate(coarse), np.concatenate(bands)
    assert np.all(m <= c) and np.array_equal(m, b.min(axis=1))
    ok = m>=0
    passed = int(ok.sum())
    return ok, dict(passed=passed, coarsePassed=int((c>=0).sum()), missedFailures=int(((c>=0)&~ok).sum()),
                    passBandOnlyFailures=int(((b[:, 0]<0)&(b[:, 1]>=0)).sum()),
                    stopBandOnlyFailures=int(((b[:, 1]<0)&(b[:, 0]>=0)).sum()),
                    bothBandFailures=int((b.max(axis=1)<0).sum()),
                    interval95=list(map(float, binomtest(passed, len(ok)).proportion_ci(method="wilson"))),
                    marginQuantiles=np.quantile(m, [.025, .5, .975]).tolist())


def compare(dense, vectors, trials, seed, scale):
    cfg = load(EX / "process.json")
    shared, individual = cfg["commonFraction"]*scale, cfg["independentFraction"]*scale
    rng = np.random.Generator(np.random.PCG64(seed))
    factors = deviations(rng.standard_normal((trials, 13)), dict(commonFraction=shared, independentFraction=individual))
    passes, results = {}, {}
    for name, d in vectors.items():
        passes[name], results[name] = evaluate(dense, factors*d)
        print(seed, name, results[name]["passed"], "/", trials, flush=True)
    first, last = passes["outer"], passes["allWide"]
    movement = dict(both=int((first & last).sum()), gained=int((~first & last).sum()),
                    lost=int((first & ~last).sum()), neither=int((~first & ~last).sum()))
    assert sum(movement.values()) == trials
    return dict(seed=seed, drawsPerDesign=trials, sharedSigma=shared, perLayerSigma=individual,
                designs=results, outerToAllWide=movement)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    designs, vectors, dense = design()
    assert len(dense.nm) == 1666
    output = dict(numpy=np.__version__, scipy=version("scipy"), rng="NumPy PCG64", subdivisions=32,
                  samples=len(dense.nm), designs=designs, maxDifference=peaks,
                  nominalProcess=compare(dense, vectors, 65536, 150877, 1),
                  doubleSpread=compare(dense, vectors, 32768, 150878, 2))
    dump(output, args.output)
