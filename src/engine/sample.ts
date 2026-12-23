// The sample: a loop over a ridge that exists nowhere, run by somebody who does not either.
import { projection, type Spot } from "./geo";
import { clamp, softBetween } from "./numbers";
import { lakeLevel } from "./sample-land";
import type { Stop, StopKind, Track, TrackFile } from "./track";

/** Far out in the Atlantic, so that nobody goes looking for it. */
export const sampleMiddle: Spot = { lat: 46.4, lon: -36.2 };
export { lakeLevel };

const start = [425, 1425, 1368] as const;
// Steps of about 24 metres: one sign east, one south, one up, in half metres. The
// path was found by a search for the least tiring way over the sample land, which is why it bends.
const steps =
  "9XP9WP:XP9WP9XP9XP:WO9XP9WP9XP:XP9XQ9WP:YP9XQ:XP9YQ:XP9YQ:YP:YP9XQ:YP:YQ9XP:XQ9YP:XQ9WP9XQ9XQ:XQ9WP9XQ9WQ9XQ:WQ9WQ8VQ9VQ9UQ8TQ8RQ8PQ8PQ8PQ8PQ8PQ8PQ8PQ8PQ8PP8PQ8PQ8PQ8PQ8OQ8MQ9LR8LQ8KS9MR8MR8NT8PS8PS8PT8PU8PT8PU8PU8PU8OU9LU;DV?@VB<VE;VE;VE:VE;VD;VB=V@>W=AX;FW9HX9JW<BW@?WC<VD<VE:VE;UF:VE:VF;UE:VD;VD<UA=W>AX9JX8NY8QW9PV8KX;GV=AV??XB<VC<WD<WD;XD;XD;XD;YC<YD;[D<UD;UF:VF:TF:UG:RD;TC<UC<XA>W@=V@>XA>Y@=TB>TC;WC<TD;PF:SG:SF:TI9VH:RK8UJ9QK9RH9QF:RF;UD;VE:YE;YF:[H9ZH:YI9XI9WI9WJ9WL8WM8XN8YO8ZW<_iNdiT^hTYhJ`fE^gF_U>c>AZ?@XA=WG:TO9YeL_hVZhQWeDV_<Y]<Z^<T_<U^<W^<W^<S^;T]<U];X];VW9[J=e9J]W9__=Z_<S^<V^<W^<R[;Q]:Q[;R[;UZ:S[:VZ;X[;]^;__=[`=[`=Z_=Y_=O^;RV9YF;hN8aR8^S9YS8ZO8XN8V;E_8RR9LO=DJD;EL9JP8E[;IdCJgHFiNKiPFiQGgL>K:=gXKf]Mf[GgZB[A>R8@^=<hK>iRDiREiQDhMFiKGhJJgGJgFLgFNfENfEOfDPfDSeCVeCSfCUfEWeDUgEUgFPgFNgGNgGNgGNhGOfFLgFPgFPeCQeCSeCUc@Td@XcATc@UdAWdBUeCTfDUgFTgFUgHRhJQiMQiNRiOSiOUiNTiNViPViPViRUiQWiRWiRXiP]iP[hNaiR_iU_eIdY<diRccFgN8`N8_O8[P8XR9YS8PV8UY:TTebSiWUhYWhPYGbS8ZT9WW9YX9SY:V];Q[;O^<Q`=Q`=OdB^cQocSpc@Wb?Uc@V]WiPilQikRhfThgeCZb?ScAYdAYhK_VhbVhWKWO9XE>`F=`D;ZFBCET8NY:IZ:K]<L^;J_=Pa?LdARfEWhIPiPYhSJf[Ng[EaaEadD_dFYgKYgKWhOTiPSiMOiMNhATe>hKBd_7bb6gX>iQDiOEiREgWHf[Ke_Hd`Jc`Qe`Ue^Sf[]hWahU`hXce]^fZQdGXV9Ia@DhHEhKEiJ=fUB`dD[fG[g<[f8Th=cV9dBIa>G_=J`=E^XCQiJNiLOiAVg<gRCiMGiNGiRGVfBTe<iRIiOMiMOiLLhNKiRCgX@e_?e_>gX@hXD[dFShFRiCTiCIe@9TEF_AbcHcaLc`Ld`Od_Md_Me_Le^Mf]Jf[Kf]IgZLf[KgZJgYIhXMhWHhWKgYIgZF`cD_eBc`Df[GgZEd`E^dIShJFgHEeGPiJWhPYgSZgS[gQ[fS[fS[fR^fS]fQ]eS_eS^eP_dO`eP_dQ_dO^eQ^fT[fV[fW_eWcaY`c]Zg^Xg`_cbgYaiTThTTiVSd]Y=[b:Y^;]Z@b]XcdiR[iRViROiTRhUOhWQhWRgXShYWhWWgXWWaaFdcg[]hTUiSWiQViTWd]ZSgXJhXCeUBdW?bY>aW>aW<]Y:Z[:ZX9SW8QW8NQQbIYgHXhHVhHUhFTiESiEQiFPiGKhKKiKGgJFfKEgKDfMDeMDfHDfJEfJDfGA^A;R8J:DCTBEfGHhKIhJNiOOiIQiLShISiEKg?9KA:GEE]BViFZgJYgI[fJZgIZfK[gJYgNYhKWhLThLNhJEeK9XH8SG;YFPfJ[eObbNfZOiWJhPIhKKhIAfDGeCFdAFcR<_`7iP8Za:JhHIhIHhJHgLIhKIhMIhLKiINhHVhCShBHgGAdI@cH>aI?bG?aF>bF@bD>bE<^G<^G<^H<^G@cFHfEThFZgGRhHJhG>aI>`J<^I;]J<^I<_I<^I=`I=_I=_H;]I9WJ9SK8OK8LK9IK9IK:HJ9GJ:GJ:GJ9HI:HK9JJ8KJ8PJ9VJ;[K>`J=`K;[K9PL:GM=AN??O??O??O??O??O??N??O??O??O??O??P??O??O??P@@O??O??P??O?>O@?O@>O@=PA>O@>O@>O??O=BN<BM9KM9LM8RM9VM9VM9XM9XN:XN9XN9WO:XN9XO9WO9WO9WP9VP9VO8UP8RP8RP";

const step = (at: number): number => {
  const sign = steps.charCodeAt(at);
  return (sign > 92 ? sign - 1 : sign) - 80;
};

/** The path in metres east and south of the middle of the map, and above the sea. */
export function samplePath(): [x: number, y: number, z: number][] {
  const path: [number, number, number][] = [[...start]];
  for (let at = 0; at < steps.length; at += 3) {
    const [x, y, z] = path[path.length - 1];
    path.push([x + step(at), y + step(at + 1), z + step(at + 2) / 2]);
  }
  return path;
}

type Runner = { readonly name: string; readonly begin: number; readonly pace: number; readonly stamina: number; readonly calm: number };
const runners = {
  you: { name: "The ridge loop", begin: Date.UTC(2025, 5, 14, 19, 5) / 1000, pace: 3.05, stamina: 0.86, calm: 104 },
  // Starts too fast, naps at the hut, wins on the way down.
  dog: { name: "The shepherd's dog", begin: Date.UTC(2025, 5, 14, 19, 5) / 1000, pace: 3.5, stamina: 0.7, calm: 82 },
} as const satisfies Record<string, Runner>;

/** Somebody runs the path: slower uphill, careful where it is steep, tired towards the end. */
export function sampleTrack(who: keyof typeof runners = "you"): Track {
  const { name, begin, pace, stamina, calm } = runners[who];
  const path = samplePath();
  const count = path.length;
  const { globe } = projection(sampleMiddle);
  const lat = new Float64Array(count);
  const lon = new Float64Array(count);
  const ele = new Float32Array(count);
  const time = new Float64Array(count);
  const heart = new Float32Array(count);
  let clock = begin;
  let beat = calm + 14;
  path.forEach(([x, y, z], at) => {
    const spot = globe(x, y);
    lat[at] = spot.lat;
    lon[at] = spot.lon;
    ele[at] = z;
    if (at) {
      const [px, py] = path[at - 1];
      const run = Math.hypot(x - px, y - py);
      const slope = clamp((ele[at] - ele[at - 1]) / run, -0.6, 0.6);
      const share = at / count;
      const tired = 1 - (1 - stamina) * softBetween(0.15, 1, share) + 0.1 * softBetween(0.93, 1, share);
      const speed = pace * tired * Math.exp(-3.1 * Math.abs(slope + 0.07)) * (1 + 0.05 * Math.sin(at * 0.21) + 0.03 * Math.sin(at * 0.67 + 2));
      const seconds = run / Math.max(0.35, speed);
      clock += seconds;
      // The heart follows the work, half a minute late.
      const work = calm + 24 + 50 * softBetween(-0.12, 0.3, slope) * (0.86 + share * 0.2);
      beat += (work - beat) * (1 - Math.exp(-seconds / 38));
    }
    time[at] = Math.round(clock);
    heart[at] = Math.round(beat);
  });
  return { name, lat, lon, ele, time, heart, pieces: [0] };
}

const places: readonly { readonly name: string; readonly kind: StopKind; readonly at: readonly [x: number, y: number] }[] = [
  { name: "Car park", kind: "place", at: [420, 1420] },
  { name: "Soup hut", kind: "hut", at: [-1960, 1010] },
  { name: "False summit", kind: "summit", at: [-1890, -1010] },
  // The highest point of the path, so that the sign says what the poster lists as the high point.
  { name: "Real summit", kind: "summit", at: [91, -1954] },
  { name: "Third summit, optional", kind: "summit", at: [2360, -40] },
  { name: "Cold lake", kind: "water", at: [60, 330] },
];

/** The points of the track that lie closest to where the photos of the sample were "taken". */
export const samplePhotoPoints = [118, 350, 546] as const;

export function sampleStops(): Stop[] {
  const { globe } = projection(sampleMiddle);
  return places.map(({ name, kind, at }) => ({ ...globe(at[0], at[1]), name, kind }));
}

export const sampleFile = (): TrackFile => ({ tracks: [sampleTrack()], stops: sampleStops() });
