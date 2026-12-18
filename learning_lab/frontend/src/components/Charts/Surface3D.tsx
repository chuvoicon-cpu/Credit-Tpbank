import { useEffect, useRef, useState } from "react";
import { PlotlyChart } from "./PlotlyChart";
import { ChartReadingGuide, type ChartGuide } from "./ChartReadingGuide";

interface Surface3DProps {
  x: number[];
  y: number[];
  z: number[][];
  xLabel: string;
  yLabel: string;
  zLabel: string;
  trajectory?: { iter: number; b1: number; b2: number; nll: number }[];
  activeStep?: number;
  dark?: boolean;
  height?: number;
  guide?: ChartGuide;
}

export function Surface3D({
  x,
  y,
  z,
  xLabel,
  yLabel,
  zLabel,
  trajectory,
  activeStep,
  dark = false,
  height = 360,
  guide,
}: Surface3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || x.length < 2 || y.length < 2 || z.length < 2) return;

    let animId = 0;
    let renderer: any = null;
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let theta = 0.75;
    let phi = 1.05;
    let radius = 4.2;

    import("three")
      .then((THREE) => {
        if (!mountRef.current) return;
        const w = container.clientWidth || 560;
        const h = height;

        try {
          renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        } catch {
          setWebglFailed(true);
          return;
        }
        renderer.setSize(w, h);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        container.innerHTML = "";
        container.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);

        const nx = x.length;
        const ny = y.length;
        const xMin = Math.min(...x), xMax = Math.max(...x);
        const yMin = Math.min(...y), yMax = Math.max(...y);
        const flatZ = z.flat();
        const zMin = Math.min(...flatZ), zMax = Math.max(...flatZ);
        const xSpan = Math.max(xMax - xMin, 1e-6);
        const ySpan = Math.max(yMax - yMin, 1e-6);
        const zSpan = Math.max(zMax - zMin, 1e-6);

        const mapX = (vx: number) => ((vx - xMin) / xSpan) * 2.2 - 1.1;
        const mapY = (vy: number) => ((vy - yMin) / ySpan) * 2.2 - 1.1;
        const mapZ = (vz: number) => ((vz - zMin) / zSpan) * 1.4 - 0.5;

        const positions: number[] = [];
        const colors: number[] = [];
        const indices: number[] = [];

        for (let i = 0; i < nx; i++) {
          for (let j = 0; j < ny; j++) {
            const val = z[i][j];
            positions.push(mapX(x[i]), mapZ(val), mapY(y[j]));
            const t = (val - zMin) / zSpan;
            const c = new THREE.Color().setHSL(0.62 - 0.58 * t, 0.78, dark ? 0.52 : 0.48);
            colors.push(c.r, c.g, c.b);
          }
        }
        for (let i = 0; i < nx - 1; i++) {
          for (let j = 0; j < ny - 1; j++) {
            const a = i * ny + j;
            const b = (i + 1) * ny + j;
            const c = (i + 1) * ny + (j + 1);
            const d = i * ny + (j + 1);
            indices.push(a, b, d, b, c, d);
          }
        }

        const geom = new THREE.BufferGeometry();
        geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        geom.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        geom.setIndex(indices);
        geom.computeVertexNormals();

        const mat = new THREE.MeshPhongMaterial({
          vertexColors: true,
          side: THREE.DoubleSide,
          shininess: 35,
          transparent: true,
          opacity: 0.9,
        });
        const mesh = new THREE.Mesh(geom, mat);
        scene.add(mesh);

        const wire = new THREE.LineSegments(
          new THREE.WireframeGeometry(geom),
          new THREE.LineBasicMaterial({ color: dark ? 0x334155 : 0x94a3b8, transparent: true, opacity: 0.2 })
        );
        scene.add(wire);

        // Trajectory path + active ball
        if (trajectory && trajectory.length > 0) {
          const pts = trajectory.map((p) => new THREE.Vector3(mapX(p.b1), mapZ(p.nll) + 0.03, mapY(p.b2)));
          const lineGeom = new THREE.BufferGeometry().setFromPoints(pts);
          scene.add(new THREE.Line(lineGeom, new THREE.LineBasicMaterial({ color: 0xfef08a })));
          const stepIdx = Math.min(activeStep ?? pts.length - 1, pts.length - 1);
          const sphere = new THREE.Mesh(
            new THREE.SphereGeometry(0.065, 16, 16),
            new THREE.MeshBasicMaterial({ color: 0xef4444 })
          );
          sphere.position.copy(pts[stepIdx]);
          scene.add(sphere);
        }

        scene.add(new THREE.AmbientLight(0xffffff, 0.75));
        const dirLight = new THREE.DirectionalLight(0xffffff, 0.85);
        dirLight.position.set(3, 5, 4);
        scene.add(dirLight);

        const axes = new THREE.AxesHelper(1.4);
        scene.add(axes);

        const updateCam = () => {
          camera.position.set(
            radius * Math.sin(phi) * Math.cos(theta),
            radius * Math.cos(phi),
            radius * Math.sin(phi) * Math.sin(theta)
          );
          camera.lookAt(0, 0.1, 0);
        };
        updateCam();

        const dom = renderer.domElement;
        const onDown = (e: MouseEvent) => {
          isDragging = true;
          prevX = e.clientX;
          prevY = e.clientY;
        };
        const onMove = (e: MouseEvent) => {
          if (!isDragging) return;
          theta += (e.clientX - prevX) * 0.008;
          phi = Math.max(0.25, Math.min(Math.PI - 0.25, phi - (e.clientY - prevY) * 0.008));
          prevX = e.clientX;
          prevY = e.clientY;
        };
        const onUp = () => {
          isDragging = false;
        };
        const onWheel = (e: WheelEvent) => {
          e.preventDefault();
          radius = Math.max(2.2, Math.min(7.5, radius + e.deltaY * 0.002));
        };

        dom.addEventListener("mousedown", onDown);
        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
        dom.addEventListener("wheel", onWheel, { passive: false });

        const animate = () => {
          animId = requestAnimationFrame(animate);
          if (!isDragging) theta += 0.002;
          updateCam();
          renderer.render(scene, camera);
        };
        animate();

        return () => {
          dom.removeEventListener("mousedown", onDown);
          window.removeEventListener("mousemove", onMove);
          window.removeEventListener("mouseup", onUp);
          dom.removeEventListener("wheel", onWheel);
        };
      })
      .catch(() => setWebglFailed(true));

    return () => {
      cancelAnimationFrame(animId);
      if (renderer) renderer.dispose();
    };
  }, [x, y, z, trajectory, activeStep, dark, height]);

  if (webglFailed) {
    return (
      <PlotlyChart
        dark={dark}
        height={height}
        data={[
          { type: "contour", x, y, z, colorscale: "Viridis" },
          ...(trajectory
            ? [
                {
                  type: "scatter",
                  mode: "lines+markers",
                  x: trajectory.map((t) => t.b1),
                  y: trajectory.map((t) => t.b2),
                  line: { color: "#ef4444" },
                  name: "Quỹ đạo tối ưu",
                },
              ]
            : []),
        ]}
        layout={{ title: `${zLabel} (2D Contour Fallback)`, xaxis: { title: xLabel }, yaxis: { title: yLabel } }}
        guide={guide}
      />
    );
  }

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2">
      <div className="flex flex-wrap items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 px-2 pb-1">
        <span>3D Three.js: X={xLabel} | Y={yLabel} | Z={zLabel}</span>
        <span>Kéo chuột để xoay · Cuộn để zoom</span>
      </div>
      <div ref={mountRef} style={{ width: "100%", height: `${height}px` }} className="cursor-grab active:cursor-grabbing" />
      {guide && <ChartReadingGuide guide={guide} />}
    </div>
  );
}
