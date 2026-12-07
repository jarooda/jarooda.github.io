import { useFrame } from "@react-three/fiber"
import { useEffect, useMemo } from "react"
import * as THREE from "three"
import { useReducedMotion } from "../systems/useReducedMotion"

const STANDS = ["int_logo_hacktiv8", "int_logo_ut"]
const SECONDS_PER_TURN = 6
const HIT_RADIUS = 0.12
const HIT_HEIGHT = 0.25

// Turns the logos on their stands; they face the room when reduced motion is on.
export default function LogoStands({ scene }: { scene: THREE.Object3D }) {
  const reducedMotion = useReducedMotion()
  const logos = useMemo(() => STANDS.flatMap((name) => scene.getObjectByName(`${name}_spin`) ?? []), [scene])

  // A logo seen edge-on is only a few pixels wide, so an invisible cylinder keeps hover and
  // clicks steady through the whole turn (raycasts ignore `visible`).
  useEffect(() => {
    const geometry = new THREE.CylinderGeometry(HIT_RADIUS, HIT_RADIUS, HIT_HEIGHT, 12).translate(0, HIT_HEIGHT / 2, 0)
    const material = new THREE.MeshBasicMaterial()
    const areas = STANDS.flatMap((name) => {
      const stand = scene.getObjectByName(name)
      if (!stand) return []
      const area = new THREE.Mesh(geometry, material)
      area.name = `${name}_hit`
      area.visible = false
      stand.add(area)
      return [area]
    })
    return () => {
      areas.forEach((area) => area.removeFromParent())
      geometry.dispose()
      material.dispose()
    }
  }, [scene])

  useEffect(() => {
    if (reducedMotion) logos.forEach((logo) => (logo.rotation.y = 0))
  }, [logos, reducedMotion])

  useFrame((_, delta) => {
    if (reducedMotion) return
    for (const logo of logos) logo.rotation.y = (logo.rotation.y + (delta * Math.PI * 2) / SECONDS_PER_TURN) % (Math.PI * 2)
  })

  return null
}
