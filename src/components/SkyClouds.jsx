import { useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Cloud, Clouds } from '@react-three/drei/core/Cloud';
import { MeshBasicMaterial } from 'three';

const cloudTexture = `data:image/svg+xml,${encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" width="512" height="256" viewBox="0 0 512 256">
    <defs>
      <radialGradient id="cloud">
        <stop offset="0" stop-color="white" stop-opacity=".95"/>
        <stop offset=".68" stop-color="white" stop-opacity=".8"/>
        <stop offset="1" stop-color="white" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <ellipse cx="145" cy="145" rx="150" ry="80" fill="url(#cloud)"/>
    <ellipse cx="285" cy="112" rx="170" ry="98" fill="url(#cloud)"/>
    <ellipse cx="405" cy="150" rx="125" ry="76" fill="url(#cloud)"/>
  </svg>
`)}`;

function MovingCloud({ reducedMotion }) {
  const cloudRef = useRef(null);
  const viewport = useThree((state) => state.viewport);
  const baseX = viewport.width * 0.035;
  const baseY = viewport.height / 2 - 1.2;
  const travel = Math.min(viewport.width * 0.14, 2.4);

  useFrame(({ clock }) => {
    if (reducedMotion || !cloudRef.current) return;

    const time = clock.getElapsedTime();
    cloudRef.current.position.x = baseX + Math.sin(time * 0.055) * travel;
    cloudRef.current.position.y = baseY + Math.sin(time * 0.12) * 0.08;
    cloudRef.current.rotation.z = Math.sin(time * 0.08) * 0.012;
  });

  return (
    <group ref={cloudRef} position={[baseX, baseY, -2]}>
      <Clouds texture={cloudTexture} limit={40} material={MeshBasicMaterial}>
        <Cloud
          bounds={[2.6, 0.75, 0.3]}
          color="#ffffff"
          fade={4}
          growth={0.25}
          opacity={0.6}
          segments={24}
          speed={reducedMotion ? 0 : 0.045}
          volume={1.3}
          smallestVolume={0.45}
        />
      </Clouds>
    </group>
  );
}

function SkyClouds({ reducedMotion = false }) {
  return (
    <div className="sky-cloud-layer" aria-hidden="true">
      <Canvas
        orthographic
        camera={{ position: [0, 0, 16], zoom: 56, near: 0.1, far: 50 }}
        dpr={[1, 1.5]}
        frameloop={reducedMotion ? 'demand' : 'always'}
        gl={{ alpha: true, antialias: false, powerPreference: 'low-power' }}
      >
        <MovingCloud reducedMotion={reducedMotion} />
      </Canvas>
    </div>
  );
}

export default SkyClouds;
