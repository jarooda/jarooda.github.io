// Education logo stands on top of the wardrobe; `link` in room.glb userData selects the entry.
export const roomLinks = {
  hacktiv8: {
    label: "Hacktiv8",
    url: "https://drive.google.com/file/d/1k_y3wLBMUdzdB7pSxQyS0AA9YXnSrVbG/view?usp=drive_link"
  },
  ut: { label: "Universitas Terbuka", url: "https://www.ut.ac.id/en/" }
} as const

export type RoomLinkId = keyof typeof roomLinks

export const isRoomLink = (value: unknown): value is RoomLinkId => typeof value === "string" && Object.hasOwn(roomLinks, value)
