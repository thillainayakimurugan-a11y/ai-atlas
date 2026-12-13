"use client";

import React, { Component, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, MeshDistortMaterial, Sparkles } from "@react-three/drei";
import * as THREE from "three";
import type { OrbState } from "@/types/atlas";

interface AtlasOrbCanvasProps {
  state: OrbState;
  audioLevel?: number;
  size?: "sm" | "md" | "lg";
}

const STATE_PALETTE: Record<
  OrbState,
  {
    core: string;
    emissive: string;
    ring: string;
    distort: number;
    speed: number;
    spin: number;
    label: string;
  }
> = {
  idle: {
    core: "#fbbf24",
    emissive: "#9333ea",
    ring: "#f59e0b",
    distort: 0.28,
    speed: 1.6,
    spin: 0.35,
    label: "STANDBY",
  },
  listening: {
    core: "#34d399",
    emissive: "#059669",
    ring: "#6ee7b7",
    distort: 0.45,
    speed: 3.2,
    spin: 0.9,
    label: "LISTENING",
  },
  thinking: {
    core: "#d946ef",
    emissive: "#7e22ce",
    ring: "#f0abfc",
    distort: 0.55,
    speed: 4.5,
    spin: 1.7,
    label: "THINKING",
  },
  speaking: {
    core: "#fb7185",
    emissive: "#d97706",
    ring: "#fde68a",
    distort: 0.42,
    speed: 3.6,
    spin: 1.1,
    label: "SPEAKING",
  },
  searching: {
    core: "#f59e0b",
    emissive: "#b45309",
    ring: "#fde047",
    distort: 0.36,
    speed: 3.8,
    spin: 2.1,
    label: "WEB SEARCH",
  },
  executing_tool: {
    core: "#f43f5e",
    emissive: "#9f1239",
    ring: "#fbbf24",
    distort: 0.5,
    speed: 4.2,
    spin: 2.4,
    label: "EXECUTING TOOL",
  },
};

function JarvisCore({ state, audioLevel = 0 }: { state: OrbState; audioLevel?: number }) {
  const coreRef = useRef<THREE.Mesh>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const ring3Ref = useRef<THREE.Mesh>(null);

  const palette = STATE_PALETTE[state];
  const coreColor = useMemo(() => new THREE.Color(palette.core), [palette.core]);
  const emissiveColor = useMemo(() => new THREE.Color(palette.emissive), [palette.emissive]);
  const ringColor = useMemo(() => new THREE.Color(palette.ring), [palette.ring]);

  useFrame((clockState, delta) => {
    const t = clockState.clock.getElapsedTime();
    const boost = 1 + Math.min(audioLevel, 1) * 0.45;
    const pulse =
      state === "speaking"
        ? 1 + Math.sin(t * 9) * 0.06 + audioLevel * 0.14
        : state === "listening"
          ? 1 + audioLevel * 0.22 + Math.sin(t * 5) * 0.03
          : 1 + Math.sin(t * 2.2) * 0.025;

    if (coreRef.current) {
      coreRef.current.scale.setScalar(pulse);
      coreRef.current.rotation.y += delta * palette.spin * 0.6;
      coreRef.current.rotation.x += delta * 0.15;
    }

    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += delta * palette.spin * boost;
      ring1Ref.current.rotation.x = Math.PI / 3 + Math.sin(t * 0.7) * 0.15;
    }

    if (ring2Ref.current) {
      ring2Ref.current.rotation.y -= delta * palette.spin * 1.3 * boost;
      ring2Ref.current.rotation.z = Math.PI / 4;
    }

    if (ring3Ref.current) {
      ring3Ref.current.rotation.x += delta * palette.spin * 0.85 * boost;
      ring3Ref.current.rotation.y += delta * 0.4;
    }
  });

  return (
    <group>
      <Float speed={2} rotationIntensity={0.35} floatIntensity={0.4}>
        <mesh ref={coreRef}>
          <icosahedronGeometry args={[1.05, 5]} />
          <MeshDistortMaterial
            color={coreColor}
            emissive={emissiveColor}
            emissiveIntensity={0.85}
            roughness={0.18}
            metalness={0.75}
            distort={palette.distort + Math.min(audioLevel, 1) * 0.25}
            speed={palette.speed}
          />
        </mesh>
      </Float>

      <mesh ref={ring1Ref}>
        <torusGeometry args={[1.55, 0.022, 16, 100]} />
        <meshStandardMaterial
          color={ringColor}
          emissive={ringColor}
          emissiveIntensity={1.2}
          transparent
          opacity={0.75}
        />
      </mesh>

      <mesh ref={ring2Ref}>
        <torusGeometry args={[1.82, 0.016, 16, 100]} />
        <meshStandardMaterial
          color={coreColor}
          emissive={coreColor}
          emissiveIntensity={1.0}
          transparent
          opacity={0.55}
        />
      </mesh>

      <mesh ref={ring3Ref}>
        <torusGeometry args={[2.06, 0.012, 12, 90]} />
        <meshStandardMaterial
          color={ringColor}
          emissive={ringColor}
          emissiveIntensity={0.9}
          transparent
          opacity={0.38}
        />
      </mesh>

      <Sparkles
        count={state === "idle" ? 28 : 52}
        scale={4.5}
        size={state === "idle" ? 1.8 : 2.6}
        speed={state === "idle" ? 0.35 : 1.1}
        color={palette.ring}
      />
    </group>
  );
}

class WebGLErrorBoundary extends Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; fallback: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export function AtlasOrbCanvas({ state, audioLevel = 0, size = "lg" }: AtlasOrbCanvasProps) {
  const palette = STATE_PALETTE[state];
  const dimensions =
    size === "sm"
      ? "h-12 w-12"
      : size === "md"
        ? "h-36 w-36"
        : "h-56 w-56 sm:h-64 sm:w-64";

  const cssFallback = (
    <div
      className={`${dimensions} relative flex items-center justify-center rounded-full`}
      style={{
        background: `radial-gradient(circle, ${palette.core}55 0%, ${palette.emissive}22 55%, transparent 72%)`,
        boxShadow: `0 0 42px ${palette.core}44`,
      }}
    >
      <div
        className="h-3/5 w-3/5 animate-pulse rounded-full border border-amber-300/50"
        style={{ backgroundColor: `${palette.core}88` }}
      />
    </div>
  );

  return (
    <div className="relative flex flex-col items-center justify-center">
      <div
        className="pointer-events-none absolute inset-0 rounded-full blur-3xl transition-colors duration-500"
        style={{
          background: `radial-gradient(circle, ${palette.core}33 0%, transparent 70%)`,
        }}
      />
      <div className={`${dimensions} relative z-10`}>
        <WebGLErrorBoundary fallback={cssFallback}>
          <Canvas camera={{ position: [0, 0, 5.2], fov: 45 }} dpr={[1, 2]}>
            <ambientLight intensity={0.65} />
            <pointLight position={[5, 5, 5]} intensity={1.8} color={palette.ring} />
            <pointLight position={[-5, -4, 3]} intensity={1.2} color={palette.core} />
            <JarvisCore state={state} audioLevel={audioLevel} />
          </Canvas>
        </WebGLErrorBoundary>
      </div>
      {size !== "sm" && (
        <div className="mt-1 flex items-center gap-2 rounded-full border border-amber-400/30 bg-[#0d0818]/75 px-3 py-1 text-[11px] font-semibold tracking-[0.2em] text-amber-300 backdrop-blur-md">
          <span
            className="h-2 w-2 rounded-full animate-pulse"
            style={{ backgroundColor: palette.core }}
          />
          {palette.label}
        </div>
      )}
    </div>
  );
}
