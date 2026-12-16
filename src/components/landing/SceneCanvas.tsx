import { Canvas, extend, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { Group, Shape } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { SceneKind } from "./Scene";

const RoundedBox = extend(RoundedBoxGeometry);
const bars = [2, 1, 4, 2, 1, 3, 1, 2, 4, 1, 2];

function Parcel() {
  return (
    <group rotation={[.44, -.76, 0]}>
      <mesh>
        <RoundedBox args={[1.96, 1.88, 1.96, 3, .067]} />
        <meshStandardMaterial color="#1263d9" metalness={.12} roughness={.4} />
      </mesh>
      <mesh position={[0, .944, 0]}>
        <boxGeometry args={[.43, .012, 1.91]} />
        <meshStandardMaterial color="#5fcaff" roughness={.34} />
      </mesh>
      <mesh position={[0, .56, .983]}>
        <boxGeometry args={[.43, .65, .009]} />
        <meshStandardMaterial color="#37a5ff" />
      </mesh>
      <mesh position={[0, .898, .936]} rotation={[.78, 0, 0]}>
        <boxGeometry args={[.43, .135, .019]} />
        <meshStandardMaterial color="#62c7ff" />
      </mesh>
      <group position={[.984, -.36, .02]} rotation={[0, Math.PI / 2, 0]}>
        <mesh>
          <RoundedBox args={[.95,.57,.025,2,.01]} />
          <meshBasicMaterial color="#a6deff" />
        </mesh>
        {bars.map((width, i) => (
          <mesh key={i} position={[(i-5)*.074,0,.016]}>
            <planeGeometry args={[width*.015,.34]} />
            <meshBasicMaterial color="#041e42" />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function fold(points: number[][]) {
  const shape = new Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) shape.lineTo(x, y);
  shape.closePath();
  return shape;
}

const lower = fold([[-1.65,-1.07],[0,.2],[1.65,-1.07]]);
const flap = fold([[-1.65,1.07],[1.65,1.07],[.08,-.24],[0,-.26],[-.08,-.24]]);
const bevel = { depth: .035, bevelThickness: .025, bevelSize: .035, bevelSegments: 3 };

function Envelope() {
  return (
    <group rotation={[-.21, .32, .19]}>
      <mesh>
        <RoundedBox args={[3.55,2.31,.36,4,.17]} />
        <meshStandardMaterial color="#1165ec" roughness={.32} metalness={.24} />
      </mesh>
      <mesh position={[0,0,.18]} rotation={[-.03,0,0]}>
        <extrudeGeometry args={[lower, bevel]} />
        <meshStandardMaterial color="#248aff" roughness={.38} />
      </mesh>
      <mesh position={[0,0,.29]} rotation={[-.08,0,0]}>
        <extrudeGeometry args={[flap, bevel]} />
        <meshStandardMaterial color="#56baff" roughness={.31} metalness={.14} />
      </mesh>
    </group>
  );
}

type Props = {
  kind: SceneKind;
  running: boolean;
  onReady: (value: boolean) => void;
  onFailure: (value: boolean) => void;
};

function Model({ kind, onReady, onFailure }: Props) {
  const object = useRef<Group>(null);
  const elapsed = useRef(0);
  const size = useThree(state => state.size);
  const canvas = useThree(state => state.gl.domElement);
  const parcel = kind === "parcel";
  const scale = Math.min(size.height / 4, size.width / (parcel ? 6.2 : 5.6));
  useEffect(() => {
    const lost = () => onFailure(true);
    canvas.addEventListener("webglcontextlost", lost);
    return () => canvas.removeEventListener("webglcontextlost", lost);
  }, [canvas, onFailure]);

  useFrame((_, delta) => {
    if (!object.current) return;
    if (elapsed.current === 0) onReady(true);
    elapsed.current += Math.min(delta, .05);
    const t = elapsed.current;
    object.current.position.y = (parcel ? -.055 : 0) + .075 * Math.sin(t * (parcel ? 1.04 : .92));
    object.current.rotation.y = .06 * Math.sin(t * .7);
    object.current.rotation.z = .018 * Math.cos(t * .82);
  });

  return (
    <>
      <hemisphereLight intensity={1.35} color="#ddeeff" groundColor="#254794" />
      <directionalLight position={[-4,6,3]} intensity={2.1} />
      <directionalLight position={[3,3,-5]} intensity={4} color="#48dfff" />
      {/* Point-light intensity compensates for the orthographic model scale. */}
      <pointLight position={[-1.65*scale,1.5*scale,1.35*scale]} intensity={16*scale*scale} color="#c7faff" />
      <pointLight position={[1.9*scale,1.4*scale,1.2*scale]} intensity={5*scale*scale} color="#65bfff" />
      <group scale={scale} position-x={size.width * (parcel ? .02 : -.02)}>
        <group ref={object}>{parcel ? <Parcel /> : <Envelope />}</group>
        {parcel && (
          <group position={[0,-1.1,-.45]} rotation={[1.83,0,0]}>
            <mesh>
              <torusGeometry args={[2.33,.009,6,128]} />
              <meshBasicMaterial color="#43eaff" />
            </mesh>
            <mesh>
              <torusGeometry args={[2.33,.045,6,128]} />
              <meshBasicMaterial color="#08ceff" transparent opacity={.13} />
            </mesh>
          </group>
        )}
      </group>
    </>
  );
}

export default function SceneCanvas(props: Props) {
  return (
    <Canvas flat orthographic camera={{ position: [0,0,800], near: 1, far: 1800, zoom: 1 }}
      dpr={[1,1.5]} frameloop={props.running ? "always" : "never"}
      gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}>
      <Model {...props} />
    </Canvas>
  );
}
