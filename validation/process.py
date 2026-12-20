"""Independent Airy transmission, paired process trials and raw count validation."""
import argparse
import csv
import io
import json
import math
import tempfile
from pathlib import Path

import numpy as np
from scipy.stats import binomtest
from reference import EX, check, cli, dump, index, peaks


def load(path):
    return json.loads(path.read_text(encoding="utf8"))


class EdgeBands:
    """Normal incidence, recursive complex transmission, no characteristic matrices."""
    def __init__(self, project, subdivisions):
        goals=project["goals"]
        assert [(g["quantity"],g["relation"],g["angleDeg"]) for g in goals] == [("T","min",0),("T","max",0)]
        grids=[np.linspace(g["startNm"],g["stopNm"],(g["points"]-1)*subdivisions+1) for g in goals]
        self.targets=np.concatenate([np.full(len(x),g["target"]) for x,g in zip(grids,goals)])
        self.sign=np.concatenate([np.ones(len(grids[0])),-np.ones(len(grids[1]))])
        self.nm=np.concatenate(grids)
        keys=[project["incident"]]+[film["material"] for film in project["layers"]]+[project["substrate"]]
        n=np.array([index(key,self.nm) for key in keys])
        assert np.all(n[[0,-1]].imag==0)
        self.r=(n[:-1]-n[1:])/(n[:-1]+n[1:])
        self.exponent=2j*np.pi*n[1:-1]/self.nm
        self.ratio=n[-1].real/n[0].real

    def margins(self, thicknesses):
        stack=np.atleast_2d(thicknesses)
        r=self.r[-1]
        t=1+r
        for j in reversed(range(stack.shape[1])):
            p=np.exp(stack[:,j,None]*self.exponent[j])
            rt=r*p*p
            s=self.r[j]
            den=1+s*rt
            t=(1+s)*t*p/den
            r=(s+rt)/den
        T=self.ratio*abs(t)**2
        return (T-self.targets)*self.sign

    def evaluate(self, thicknesses):
        result=[]
        for start in range(0,len(thicknesses),48):
            margins=self.margins(thicknesses[start:start+48])
            result.append(np.min(margins,axis=1))
        return np.concatenate(result)


def stream(seed):
    mask=2**32-1
    while True:
        seed=(seed+0x6d2b79f5)&mask
        t=((seed^(seed>>15))*(seed|1))&mask
        t^=(t+(t^(t>>7))*(t|61))&mask
        yield (t^(t>>14))/2**32


def js_gaussian(seed):
    u=stream(seed)
    while True:
        radius=math.sqrt(-2*math.log(1-next(u)))
        a=2*math.pi*next(u)
        yield radius*math.cos(a)
        yield radius*math.sin(a)


def deviations(normals, settings):
    a=math.sqrt(math.log1p(settings["commonFraction"]**2))
    b=math.sqrt(math.log1p(settings["independentFraction"]**2))
    return np.exp(a*normals[:,[0]]+b*normals[:,1:]-.5*(a*a+b*b))


def replay(project, thickness, coarse):
    settings=load(EX/"process.json")
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/"optimized.json"
        path.write_text(json.dumps(project),encoding="utf8")
        report=json.loads(cli("process",path,EX/"process.json"))
        detailed=json.loads(cli("process",path,EX/"process-fine.json"))
    n=settings["trials"]
    shape=(n,len(thickness)+1)
    normals=np.fromiter(js_gaussian(settings["seed"]),float,count=math.prod(shape)).reshape(shape)
    d=thickness*deviations(normals,settings)
    margin=coarse.evaluate(d)
    check("jsProcessMargins",margin,[row["margin"] for row in report["rows"]])
    worst=int(margin.argmin())
    check("jsWorstStack",d[worst],report["worst"]["thicknessNm"])
    passed=int((margin>=0).sum())
    assert report["passed"]==passed
    assert report["worst"]["trial"]==worst+1
    check("jsWilson",report["interval95"],binomtest(passed,n).proportion_ci(method="wilson"))
    check("jsQuantiles",report["marginQuantiles"],np.quantile(margin,[.025,.5,.975]))
    assert sum(row["count"] for row in report["failureLocations"])==n-passed
    fine=EdgeBands(project,8).evaluate(d)
    check("jsDenseProcess",fine,[row["margin"] for row in detailed["rows"]])
    check("jsCoarseReplay",margin,[row["coarseMargin"] for row in detailed["rows"]])
    assert detailed["coarsePassed"]==passed and detailed["passed"]==int((fine>=0).sum())
    assert detailed["missedFailures"]==passed-detailed["passed"]
    return {"trials":n,"passed":passed,"minimum":float(margin.min()),"interval95":report["interval95"],
            "eightfoldPasses":detailed["passed"],"missedFailures":detailed["missedFailures"]}


def process(trials, subdivisions):
    project=load(EX/"edge.json")
    coarse,verify,dense=[EdgeBands(project,i) for i in (1,8,subdivisions)]
    cfg=load(EX/"process.json")
    seed=150876
    rng=np.random.Generator(np.random.PCG64(seed))
    relative=deviations(rng.standard_normal((trials,len(project["layers"])+1)),cfg)
    offsets=np.linspace(-.01,.01,41)
    results={}
    for mode in ["search","refine","drift"]:
        report=json.loads(cli("design",EX/"edge.json",EX/(mode+".json")))
        updated=report["project"]
        d=np.array([layer["thicknessNm"] for layer in updated["layers"]])
        train=coarse.margins(d)[0]
        check("targetSamples"+mode,train,[r["margin"] for r in report["after"]["rows"]])
        for scenario in report["scenarios"]:
            tested=verify.margins(d*(1+scenario["offset"]))[0]
            check("scenario"+mode,tested.min(),scenario["worst"]["margin"])
        fine=dense.margins(d)[0]
        assert train.min()>=0
        assert (fine.min()<0)==(mode=="search")
        jittered=dense.evaluate(d[None,:]*(1+offsets[:,None]))
        item={"valuesNm":report["solution"]["valuesNm"],"rounds":len(report["rounds"]),
              "trainingMargin":float(train.min()),"nominalMargin":float(fine.min()),
              "limitingNm":float(dense.nm[fine.argmin()]),"driftPasses":int((jittered>=0).sum()),
              "driftMinimum":float(jittered.min()),"driftAtMinimum":float(offsets[jittered.argmin()])}
        if mode=="drift":
            item["sameDrawReplay"]=replay(updated,d,coarse)
        stacks=relative*d
        sampled=coarse.evaluate(stacks)
        resolved=dense.evaluate(stacks)
        assert np.all(resolved<=sampled+2e-12)
        passes=int((resolved>=0).sum())
        item.update({"sampledPasses":int((sampled>=0).sum()),"resolvedPasses":passes,
                     "missedFailures":int(((sampled>=0)&(resolved<0)).sum()),
                     "interval95":list(map(float,binomtest(passes,trials).proportion_ci(method="wilson"))),
                     "marginQuantiles":np.quantile(resolved,[.025,.5,.975]).tolist()})
        print(mode,"complete",passes,"/",trials,flush=True)
        results[mode]=item
    return {"drawsPerDesign":trials,"sharedSigma":cfg["commonFraction"],"perLayerSigma":cfg["independentFraction"],
            "rng":"NumPy PCG64","seed":seed,"subdivisions":subdivisions,"wavelengths":len(dense.nm),
            "systematicOffsets":offsets.tolist(),"designs":results}


def counts():
    file=EX/"counts.csv"
    raw=list(csv.DictReader(io.StringIO(file.read_text(encoding="utf8"))))
    report=json.loads(cli("calibrate",file))
    assert [row["reason"] for row in report["issues"]]==["saturation","snr","range","reference"]
    # Differentiate the four-input ratio numerically, not by using its implemented partials.
    def ratio(x):
        s,d,r,q=x
        return q*(s-d)/(r-d)
    for record in report["records"]:
        if "reason" in record:
            continue
        row=raw[record["line"]-2]
        names=["sample","dark","reference","standard"]
        mean=np.array([float(row[k]) for k in names])
        sig=np.array([float(row[k+"Sigma"]) for k in names])
        pieces=[(ratio(mean+v)-ratio(mean-v))/.02 for v in np.diag(sig)*.01]
        check("countRatio",record["observation"]["value"],ratio(mean))
        check("countUncertainty",record["observation"]["sigma"],np.linalg.norm(pieces))
        check("countComponents",pieces,[record["components"][k] for k in names])
    rng=np.random.default_rng(15902)
    obs=report["records"][39]
    assert "observation" in obs
    m=np.array([obs["raw"][k] for k in names])
    s=np.array([obs["raw"][k+"Sigma"] for k in names])
    simulated=ratio(rng.normal(m,s,size=(200000,4)).T)
    sigma=float(simulated.std(ddof=1))
    assert abs(sigma/obs["observation"]["sigma"]-1)<.01
    return {"retained":report["accepted"],"excluded":report["rejected"],"monteCarlo":len(simulated),
            "line":obs["line"],"sigmaMC":sigma,"sigmaLinearized":obs["observation"]["sigma"]}


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--trials",type=int,default=16384)
    parser.add_argument("--subdivisions",type=int,default=32)
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    dump({"counts":counts(),"edge":process(args.trials,args.subdivisions),"maxDifference":peaks},args.output)
