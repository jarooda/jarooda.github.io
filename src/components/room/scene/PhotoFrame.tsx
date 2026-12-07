import { useEffect } from "react"
import * as THREE from "three"

// Opening inside the frame of `deco_painting`, in its local space (the frame faces +X).
const WIDTH = 0.64
const HEIGHT = 0.42
const CENTER = new THREE.Vector3(0.0145, 0.25, 0)

// Shows the random photo that the splash (RoomSplash.astro) started downloading. The modeled
// painting underneath stays visible until it has loaded, and whenever picsum cannot be reached.
export default function PhotoFrame({ scene }: { scene: THREE.Object3D }) {
  useEffect(() => {
    const frame = scene.getObjectByName("deco_painting")
    if (!frame) return
    let cleanup: (() => void) | undefined
    let cancelled = false

    window.__roomPhoto?.then((image) => {
      if (cancelled || !image) return
      const texture = new THREE.Texture(image)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.anisotropy = 4
      texture.needsUpdate = true
      const geometry = new THREE.PlaneGeometry(WIDTH, HEIGHT)
      const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 })
      const photo = new THREE.Mesh(geometry, material)
      photo.name = "deco_painting_photo"
      photo.position.copy(CENTER)
      photo.rotation.y = Math.PI / 2
      photo.receiveShadow = true
      frame.add(photo)
      cleanup = () => {
        photo.removeFromParent()
        geometry.dispose()
        material.dispose()
        texture.dispose()
      }
    })

    return () => {
      cancelled = true
      cleanup?.()
    }
  }, [scene])

  return null
}
