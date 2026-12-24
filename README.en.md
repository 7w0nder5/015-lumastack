# LumaStack · Thin-film optics · 015

**Can a filter fail between two passing samples?** This 12-film short-pass design clears every limit on a 5 nm grid. Sampling at 443.90625 nm reveals only **79.9636%** transmission against an 80% requirement.

**[Inspect the missed dip ↗](https://7w0nder5.github.io/015-lumastack/?lang=en#audit)** · [Thickness bias](https://7w0nder5.github.io/015-lumastack/?lang=en#bias) · [Live workbench](https://7w0nder5.github.io/015-lumastack/?lang=en) · [Offline archive](https://github.com/7w0nder5/015-lumastack/releases/latest) · [中文](README.md)

Use **EN** in the top toolbar when starting from the Chinese version. Compare the original, refined and drift-aware designs. The plot is recomputed in the browser. A separate table records an independent simulation of the same thickness errors across all three designs.

[![Inspecting a 12-film filter at the limiting wavelength](docs/audit.png)](https://7w0nder5.github.io/015-lumastack/?lang=en#audit)

**[Reproduce the simulation](tests/grid-resolution.test.mjs)** · `node --test tests/grid-resolution.test.mjs`

Hold the stack fixed and double the grid density. Two subdivisions still pass. Four expose the dip, and 32 locate the sampled minimum.

| Design | Lowest nominal margin on 1,666 samples | Passes under 41 shared offsets | Passes under 16,384 random draws |
| --- | ---: | ---: | ---: |
| Original grid | −0.0364 pp | 11 | 3,072 |
| Refined grid | +0.0903 pp | 25 | 3,311 |
| Shared drift included | +0.3279 pp | 41 | 4,602 |

Offsets span −1% to +1%. The random draws use 0.4% shared and 1.2% independent relative standard deviations, with a single physical stack per draw. The coarse grid would have accepted 527 additional failing stacks in the last case. These are simulated pass fractions. Real process yield requires measured process data. [Independent calculation](validation/process.py) · [Recorded results](validation/process.json)

In the [web app](https://7w0nder5.github.io/015-lumastack/?lang=en), press `/` or select the search icon. Search in English or Chinese, then use the arrow keys and `Enter`. Switching views keeps your data. Built-in examples open in a separate tab.

## Hold out a measurement angle

For ellipsometry, fit the 2,004 observations at 50° and 60°. Reserve the 1,002 observations at 70° for an independent check. Keep this split fixed when comparing dispersion models.

[Optics](src/optics.mjs) · [Fit](src/fit.mjs) · [Material data](docs/materials.md) · [Public replay](docs/validation.md)

## Can the same 12 layers tolerate more variation?

[Compare four designs](https://7w0nder5.github.io/015-lumastack/?lang=en#robust). All four retain the original limits. With a reserve of 0.1 percentage points on both bands, the four-variable search passed 18,318 of 65,536 fresh draws. Freeing all 12 layers alone reduced that count to 7,062. Asking for 10 points of passband reserve and 1 point of stopband reserve with four variables produced zero passes. Combining the two changes produced **65,498 passes and 38 failures**.

Every design saw the same sequence of relative errors. The simulated results depend on the assumed distribution, parameter bounds and search. [See the two spread levels and failure counts](validation/guardbands.json).

## What you can do

- [Design a mirror](https://7w0nder5.github.io/015-lumastack/?lang=en#mirror) or [inspect a 1550 nm cavity](https://7w0nder5.github.io/015-lumastack/?lang=en#cavity). Plot reflection, transmission, film absorption, s/p separation, phase, delay and dispersion. Pick an angle and wavelength on the map and inspect local fields.
- [Optimize an antireflection coating](https://7w0nder5.github.io/015-lumastack/?lang=en#arc) with linked thicknesses, bounds, polarization and angle constraints. Recheck between samples, add limiting wavelengths and export the revised project.
- [Recover oxide thickness](https://7w0nder5.github.io/015-lumastack/?lang=en#oxide) from intensity ratios or ellipsometry. Calibrate spectrometer counts with a shared dark reading, review excluded rows and reserve angles for evaluation. Compare an alternative material or angle assumption on the same data.
- [Estimate photocurrent](https://7w0nder5.github.io/015-lumastack/?lang=en#detector), [track a plasmon dip](https://7w0nder5.github.io/015-lumastack/?lang=en#sensor) or [sum back reflections](https://7w0nder5.github.io/015-lumastack/?lang=en#window). These labs use the same optical solver.

[![Dielectric mirror and spectral readout](docs/mirror.png)](https://7w0nder5.github.io/015-lumastack/?lang=en#mirror)

## Why a peak can look too low

In the [telecom filter](https://7w0nder5.github.io/015-lumastack/?lang=en#cavity), change the Gaussian FWHM from 5 nm to 2 nm. At 1550 nm the simulated reading rises from **83.951%** to **93.936%** while the ideal transmission remains **96.699%**. Both scans use the same 0.25 nm sampling interval. The [independent calculation](validation/instrument.json) compares discrete convolution with continuous integration.

## Run locally

Extract the [offline archive](https://github.com/7w0nder5/015-lumastack/releases/latest) and open `LumaStack.html`, or open `docs/index.html` in a checkout. The standalone app includes the material data, ten basic designs, three worked cases and local calculation workers. It needs no server. Source links open external sites. The public instrument file is downloaded separately.

The CLI needs Node.js 22 or newer. No runtime packages are required.

```sh
node cli.mjs examples
node cli.mjs point examples/mirror.json 1064
node cli.mjs instrument-csv examples/cavity.json 5 gaussian > readings.csv
node cli.mjs optimized examples/edge-all.json examples/guardbands.json > optimized.json
node cli.mjs check optimized.json 32
node cli.mjs calibrated examples/counts.csv > corrected.csv
node cli.mjs fit examples/oxide.json corrected.csv
node cli.mjs compare examples/thin-oxide.json examples/bias.csv examples/film-change.json
node cli.mjs --help
```

Lengths are in vacuum nm and angles in degrees from the normal. Power fractions are in [0,1]. Use n + ik with exp(−iωt) and Δ = arg(rp/rs). Project JSON stores the stack, materials, sweep, targets and variables. Save data and reports separately. The measurement CSV header is `wavelengthNm,angleDeg,channel,value,sigma,role`. Use R, T, Rs, Rp, Ts, Tp, psiDeg or deltaDeg. Roles are fit and check. See the [examples](examples).

## Validation and limits

The [three-hour optical run](validation/stress.json) covered 25,043,456 random stacks and 50,086,912 polarization comparisons. The largest power-balance discrepancy was about 7.55×10⁻¹⁵. [Minute-by-minute records](validation/progress.jsonl) and the [offline Edge check](validation/browser.json) document the two separate tests.

On the [public FAIRmat instrument file](https://github.com/FAIRmat-NFDI/pynxtools-ellips/blob/96a451665f9415317a69d3028ff15e4f47dce4e7/examples/test-data.dat), fitting the 50° and 60° scans gives 2.11158 nm for a particular SiO₂ / Si model over 400–900 nm. Held-out 70° RMS errors are 0.03424° for Ψ and 0.15877° for Δ. File error columns set relative weights. The nominal label is insufficient to establish traceable accuracy. [Six model and holdout comparisons](validation/public.json)

The solver assumes coherent plane waves, isotropic uniform films and a semi-infinite substrate, except for the explicit incoherent plate calculation. The bandwidth view convolves power with a Gaussian or triangular line shape under flat illumination and detector response. It leaves the optimizer and inverse solver unchanged. Scattering, roughness, gain and carrier transport are outside the model. Check optical constants, geometry, sampling and calibration for each physical sample.

```sh
node tools/build.mjs
node --test
node validation/stress.mjs --batches 6
node validation/check-stress.mjs validation 10800
python tools/package.py out
```

[Optical references](validation/reference.json) · [Controlled coverage study](validation/retrieval.json) · [Capacity checks](validation/capacity.json) · [Materials and DOI links](docs/materials.md) · [Reproduction guide in Chinese](docs/validation.md)


---

[Project index](https://github.com/7w0nder5)　·　[CI runs](https://github.com/7w0nder5/015-lumastack/actions)
