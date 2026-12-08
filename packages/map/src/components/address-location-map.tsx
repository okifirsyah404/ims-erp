"use client"

import { MapContainer, Marker, TileLayer } from "react-leaflet"

import { cn } from "@ims-erp/ui/lib/utils"

import {
  ATTRIBUTION,
  DEFAULT_TILE_URL,
  markerIcon,
} from "./address-location-picker"

/**
 * Read-only map of one saved address point: same tiles, attribution and
 * marker as {@link AddressLocationPicker}, with no click, drag or inputs.
 *
 * @remarks
 * Render it only when both coordinates are set; the caller shows its own
 * empty state otherwise.
 */
export function AddressLocationMap({
  latitude,
  longitude,
  label,
  className,
  height = "16rem",
}: {
  latitude: number
  longitude: number
  /** Accessible name of the map region, resolved by the caller. */
  label: string
  className?: string
  height?: string
}) {
  return (
    <div
      role="region"
      aria-label={label}
      className={cn("isolate overflow-hidden rounded-lg border", className)}
      style={{ height }}
    >
      <MapContainer
        center={[latitude, longitude]}
        zoom={16}
        scrollWheelZoom={false}
        dragging
        className="h-full w-full"
        attributionControl
      >
        <TileLayer
          url={import.meta.env.VITE_MAP_TILE_URL || DEFAULT_TILE_URL}
          attribution={ATTRIBUTION}
        />
        <Marker
          position={[latitude, longitude]}
          icon={markerIcon}
          interactive={false}
        />
      </MapContainer>
    </div>
  )
}
