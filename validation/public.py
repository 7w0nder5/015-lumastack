"""Reproduce the FAIRmat oxide example without redistributing instrument data."""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile
from urllib.request import urlopen

import numpy as np
from scipy.optimize import least_squares
import tmm
from reference import EX,cli,index,check,dump,peaks

REVISION="96a451665f9415317a69d3028ff15e4f47dce4e7"
URL=f"https://raw.githubusercontent.com/FAIRmat-NFDI/pynxtools-ellips/{REVISION}/examples/test-data.dat"
DIGEST="00dab38092159f7c4fcbe137972f79ae578fbf3725557fcaa51b3f1e109fc43e"


def load(path,fetch):
    if not path.exists() and fetch:
        buf=urlopen(URL,timeout=60).read()
        if hashlib.sha256(buf).hexdigest()!=DIGEST:
            raise ValueError("Download digest differs")
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_bytes(buf)
    if hashlib.sha256(path.read_bytes()).hexdigest()!=DIGEST:
        raise ValueError("Expected the pinned FAIRmat example file")
    lines=path.read_text(encoding="utf8").splitlines()
    if lines[0]!="2nm SiO2 on Si on RC2" or lines[2]!="Angstroms":
        raise ValueError("Unexpected instrument metadata")
    return np.array([line.split("\t")[1:] for line in lines[3:] if line.startswith("E\t")],float)


def wrapped(y):
    return (y+180)%360-180


def direct(nm,angle,film,substrate,d):
    # Independent single-film Airy solution using both Fresnel amplitudes.
    x=np.sin(np.deg2rad(angle))
    q=[np.sqrt((n+0j)**2-x**2) for n in [1,film,substrate]]
    phase=np.exp(4j*np.pi*d*q[1]/nm)
    def standard(Y):
        x,y,z=Y
        first=(x-y)/(x+y)
        last=(y-z)/(y+z)
        return (first+last*phase)/(1+first*last*phase)
    s=standard(q)
    p=-standard([1/q[0],film**2/q[1],substrate**2/q[2]])
    # This instrument file is compared to the conjugated complex ratio.
    return np.rad2deg(np.arctan(abs(p/s))),np.angle(np.conj(p/s),deg=True)%360


def evaluate(folder,path,raw,low,high,film_id,substrate_id,hold):
    selection=raw[(raw[:,0]>=10*low)&(raw[:,0]<=10*high)]
    wl,angle,psi,delta,sigma_psi,sigma_delta=selection.T
    nm=wl/10
    fit=angle!=hold
    film=index(film_id,nm)
    silicon=index(substrate_id,nm)
    def residual(x):
        p,d=direct(nm,angle,film,silicon,x[0])
        return np.r_[((p-psi)/sigma_psi)[fit],(wrapped(d-delta)/sigma_delta)[fit]]
    solution=least_squares(residual,[4.0],bounds=([.05],[8.0]),ftol=1e-13,xtol=1e-13,gtol=1e-13)
    if not solution.success:
        raise ValueError(solution.message)
    best=float(solution.x[0])
    p,d=direct(nm,angle,film,silicon,best)
    project=json.loads((EX/"thin-oxide.json").read_text(encoding="utf8"))
    project["substrate"]=substrate_id
    project["layers"][0]["material"]=film_id
    project["sweep"].update(startNm=low,stopNm=high,points=high-low+1)
    model=folder/"project.json"
    model.write_text(json.dumps(project),encoding="utf8")
    csv=folder/"measured.csv"
    csv.write_text(cli("vase",path,low,high,hold,-1),encoding="utf8")
    search=folder/"search.json"
    search.write_text(json.dumps({"starts":3,"iterations":30,"weightMode":"relative"}),encoding="utf8")
    report=json.loads(cli("fit",model,csv,search))
    result=report["solution"]["valuesNm"][0]
    check("thicknessNm",result,best,2e-6)
    check("fitCount",report["train"]["count"],int(2*fit.sum()),0)
    check("checkCount",report["check"]["count"],int(2*(~fit).sum()),0)
    check("weightedSum",report["solution"]["sumSquares"],float(2*solution.cost),1e-5)
    for i in range(0,len(nm),47):
        t=tmm.ellips([1,film[i],silicon[i]],[np.inf,best,np.inf],np.deg2rad(angle[i]),nm[i])
        check("psiDeg",p[i],np.rad2deg(t["psi"]))
        check("deltaDeg",wrapped(d[i]-(180-np.rad2deg(t["Delta"]))),0)
    def rms(x):
        return float(np.sqrt(np.mean(x**2)))
    test_psi=rms((p-psi)[~fit])
    test_delta=rms(wrapped(d-delta)[~fit])
    for row in report["check"]["byChannel"]:
        check("holdoutRmsDeg",row["rms"],test_psi if row["channel"]=="psiDeg" else test_delta,1e-5)
    return {"film":film_id,"substrate":substrate_id,"minNm":low,"maxNm":high,"heldAngleDeg":hold,
            "fitCount":report["train"]["count"],"checkCount":report["check"]["count"],
            "thicknessNm":result,"scipyNm":best,"weightMode":report["weightMode"],
            "weightedSumPerDof":report["weightedSumPerDof"],
            "checkRmsDeg":{r["channel"]:r["rms"] for r in report["check"]["byChannel"]}}


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("instrument_file",type=Path)
    parser.add_argument("--fetch",action="store_true")
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    raw=load(args.instrument_file,args.fetch)
    with tempfile.TemporaryDirectory() as temp:
        def run(hold=70,low=400,high=900,film="silica",substrate="silicon"):
            return evaluate(Path(temp),args.instrument_file.resolve(),raw,low,high,film,substrate,hold)
        cases=[run(),run(50),run(60),run(high=800),run(high=800,substrate="siliconAspnes"),
               run(film="silicaFilm")]
    dump({"source":URL,"sha256":DIGEST,"headerNominalNm":2,"deltaSign":-1,
          "observations":len(raw),"runs":cases,"maxDifference":peaks},args.output)
