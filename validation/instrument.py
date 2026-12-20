"""Check sampled line shapes against Python tmm and continuous quadrature."""
import argparse
from importlib.metadata import version
import json
from pathlib import Path
import numpy as np
from scipy.integrate import quad
import tmm

from reference import EX, cli, check, dump, index, peaks


def stack(name):
    project = json.loads((EX / (name+".json")).read_text(encoding="utf8"))
    settings = project["sweep"]
    angle = np.deg2rad(settings["angleDeg"])
    media = [project["incident"], *[layer["material"] for layer in project["layers"]], project["substrate"]]
    d = [np.inf, *[layer["thicknessNm"] for layer in project["layers"]], np.inf]
    assert settings["polarization"] == "mean"

    def power(w):
        constants = {key: index(key, w) for key in set(media)}
        ns = np.array([constants[key] for key in media])
        s, p = [tmm.coh_tmm(pol, ns, d, angle, w) for pol in ("s", "p")]
        r, t = [(s[key]+p[key])/2 for key in ("R", "T")]
        return np.array([r, t, 1-r-t])
    grid = np.linspace(settings["startNm"], settings["stopNm"], settings["points"])
    return grid, power


def continuous(power, shape, width):
    # Full triangle or Gaussian through ±8σ. Integrate both sides about 1550 nm.
    if shape == "triangle":
        scale, end = width, 1.
        weight = lambda z: 1-abs(z)
    else:
        scale, end = width / np.sqrt(8*np.log(2)), 8.
        weight = lambda z: np.exp(-z*z/2)
    integrand = lambda z: weight(z)*(power(1550-z*scale)[1]+power(1550+z*scale)[1])/2
    area, err = quad(integrand, 0, end, epsabs=1e-10, epsrel=1e-10)
    if err > 1e-9:
        raise ValueError("Quadrature did not converge")
    return area / quad(weight, 0, end)[0]


def study(name, widths):
    grid, power = stack(name)
    ideal = np.array([power(w) for w in grid])
    step = grid[1]-grid[0]
    cases = []
    for width in widths:
        for shape in ("gaussian", "triangle"):
            report = json.loads(cli("instrument", EX / (name+".json"), width, shape))
            assert report["shape"] == shape and report["fwhmNm"] == width
            assert report["stepNm"] == step
            radius = int(np.ceil((4/np.sqrt(8*np.log(2)) if shape == "gaussian" else 1)*width/step))
            assert report["radius"] == radius and report["validCount"] == len(grid)-2*radius
            rows = report["rows"]
            check("wavelengthNm", np.array([r["wavelengthNm"] for r in rows]), grid)
            offset = step * np.arange(-radius, radius+1) / width
            weights = np.maximum(0, 1-abs(offset)) if shape == "triangle" else 2**(-4*offset**2)
            weights /= weights.sum()
            for i, key in enumerate("RTA"):
                read = "read"+key
                assert all(row[read] is None for row in rows[:radius]+rows[-radius:])
                expected = np.convolve(ideal[:, i], weights, mode="valid")
                check(key, [row[key] for row in rows], ideal[:, i])
                check(read, [row[read] for row in rows[radius:-radius]], expected)
            case = dict(shape=shape, fwhmNm=width, validSamples=report["validCount"])
            if name == "cavity":
                center = grid.tolist().index(1550)
                reading = rows[center]["readT"]
                integral = continuous(power, shape, width)
                # The discretization difference and code agreement are distinct tests.
                if abs(reading-integral) >= 0.0006:
                    raise ValueError((shape, width, reading, integral))
                case.update(idealT=rows[center]["T"], readT=reading, integratedT=integral,
                            differenceT=reading-integral,
                            minReadT1549to1551=min(r["readT"] for r in rows if 1549<=r["wavelengthNm"]<=1551))
            cases.append(case)
    return cases


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    results = dict(numpy=np.__version__, tmm=version("tmm"), scipy=version("scipy"),
                   cavity=study("cavity", [1, 2, 5, 10]), splitter=study("splitter", [5.35, 11]),
                   maxDifference=peaks)
    dump(results, args.output)
