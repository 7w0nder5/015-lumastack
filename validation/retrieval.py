"""Assess noise coverage and model mismatch in a controlled virtual oxide experiment."""
import argparse
import json
from pathlib import Path
import subprocess
import numpy as np
from scipy.optimize import least_squares
from scipy.stats import binomtest

from reference import ROOT, check, dump, index, peaks
from public import direct, wrapped

TRUTH = 2.0
SIGMA = np.array([.035, .08])
SEED = 153002


def predict(nm, angle, material, backing, d):
    psi, opposite_delta=direct(nm,angle,index(material,nm),index(backing,nm),d)
    return np.stack([psi,(-opposite_delta)%360],axis=-1)


def run(trials):
    wavelengths=np.arange(400,801,10,dtype=float)
    nm=np.tile(wavelengths,3)
    angle=np.repeat([50.,60.,70.],wavelengths.size)
    train=angle!=70
    grid=[[float(x),float(a),"fit" if t else "check"] for x,a,t in zip(nm,angle,train)]
    noise=np.random.Generator(np.random.PCG64(SEED)).normal(size=(trials,len(nm),2))*SIGMA
    def solve(data):
        def fun(x):
            diff=predict(nm[train],angle[train],"silica","silicon",x[0])-data[train]
            diff[:,1]=wrapped(diff[:,1])
            return (diff/SIGMA).ravel()
        r=least_squares(fun,[4.],bounds=(.05,8.),ftol=1e-12,xtol=1e-12,gtol=1e-12)
        if not r.success:
            raise ValueError(r.message)
        return float(r.x[0]),float(1/np.linalg.norm(r.jac))
    cases=[]
    for film,substrate,offset in [("silica","silicon",0.),("silica","silicon",.05),
                                 ("silicaFilm","silicon",0.),("silica","siliconAspnes",0.)]:
        ideal=predict(nm,angle+offset,film,substrate,TRUTH)
        measured=ideal+noise
        measured[:,:,1]%=360
        estimates=[]
        for start in range(0,trials,128):
            block=measured[start:start+128]
            payload=json.dumps(dict(grid=grid,sigma=SIGMA.tolist(),trials=block.tolist()),allow_nan=False)
            response=subprocess.run(["node","validation/retrieval.mjs"],cwd=ROOT,input=payload,encoding="utf8",
                                    capture_output=True)
            if response.returncode:
                raise ValueError(response.stderr[:800])
            estimates.extend(json.loads(response.stdout))
        result=np.array(estimates)
        for i in np.unique(np.linspace(0,trials-1,11,dtype=int)):
            x,se=solve(measured[i])
            check("scipyThicknessNm",x,result[i,0],5e-6)
            check("scipyLocalErrorNm",se,result[i,1],1e-6)
        d,errors,fit,held=result.T
        hits=int(np.count_nonzero(abs(d-TRUTH)<=1.959963984540054*errors))
        cases.append({"generatedFilm":film,"generatedSubstrate":substrate,"angleOffsetDeg":offset,
                      "biasNm":float(d.mean()-TRUTH),"sdNm":float(d.std(ddof=1)),
                      "rmseNm":float(np.mean((d-TRUTH)**2)**.5),"meanLocalErrorNm":float(errors.mean()),
                      "meanTrainRms":float(fit.mean()),"meanCheckRms":float(held.mean()),
                      "insideNominal95":hits,"coverage":hits/trials,
                      "coverageWilson95":list(map(float,binomtest(hits,trials).proportion_ci(method="wilson")))})
        print(film,substrate,offset,hits,"/",trials,flush=True)
    if trials>=2048:
        center=cases[0]
        assert abs(center["coverage"]-.95)<.025
        assert abs(center["sdNm"]/center["meanLocalErrorNm"]-1)<.08
    return {"synthetic":True,"trialsPerCase":trials,"truthNm":TRUTH,"seed":SEED,"wavelengthsNm":wavelengths.tolist(),
            "fitAnglesDeg":[50,60],"checkAnglesDeg":[70],"fitFilm":"silica","fitSubstrate":"silicon",
            "channels":["psiDeg","deltaDeg"],"sigmaDeg":SIGMA.tolist(),"cases":cases,"maxDifference":peaks}


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--trials",type=int,default=4096)
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    dump(run(args.trials),args.output)
