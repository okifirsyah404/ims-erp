"use client"

import { useEffect } from "react"
import L from "leaflet"
import {
  Circle,
  MapContainer,
  Marker,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet"

import { cn } from "@ims-erp/ui/lib/utils"

import {
  ATTRIBUTION,
  DEFAULT_TILE_URL,
  markerIcon,
  RADIUS_PATH_OPTIONS,
} from "./address-location-picker"

/** One pin with its check-in radius on the overview map. */
export type TOverviewSite = {
  id: string
  /** Shown in the pin tooltip. */
  label: string
  latitude: number
  longitude: number
  /** Effective radius in metres; drawn as an `L.circle`. */
  radiusMeters: number
  /** Inactive sites are drawn dashed and grey. */
  isActive?: boolean
}

const INACTIVE_PATH_OPTIONS = {
  ...RADIUS_PATH_OPTIONS,
  color: "#6b7280",
  fillColor: "#9ca3af",
  dashArray: "4 4",
}

/** Fit the view to every circle; re-run when a site or a radius changes. */
function FitToSites({ sites }: { sites: TOverviewSite[] }) {
  const map = useMap()
  const signature = sites
    .map(
      (site) =>
        `${site.id}:${site.latitude}:${site.longitude}:${site.radiusMeters}`
    )
    .join("|")

  useEffect(() => {
    if (sites.length === 0) return
    let bounds: L.LatLngBounds | null = null
    for (const site of sites) {
      const circleBounds = L.latLng(site.latitude, site.longitude).toBounds(
        site.radiusMeters * 2
      )
      bounds = bounds ? bounds.extend(circleBounds) : circleBounds
    }
    if (bounds) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 18 })
    // The signature captures every value the bounds depend on.
  }, [signature, map])

  return null
}

/**
 * Read-only map of several sites: a pin per site and its check-in radius as
 * a circle, fitted to show them all. Same tiles, attribution and marker as
 * {@link AddressLocationPicker}.
 *
 * @remarks
 * The caller passes only sites with a point and shows its own empty state
 * when there are none.
 */
export function SitesOverviewMap({
  sites,
  label,
  className,
  height = "20rem",
}: {
  sites: TOverviewSite[]
  /** Accessible name of the map region, resolved by the caller. */
  label: string
  className?: string
  height?: string
}) {
  const first = sites[0]
  const center: [number, number] = first
    ? [first.latitude, first.longitude]
    : [-2.5, 118]

  return (
    <div
      role="region"
      aria-label={label}
      className={cn("isolate overflow-hidden rounded-lg border", className)}
      style={{ height }}
    >
      <MapContainer
        center={center}
        zoom={first ? 16 : 5}
        scrollWheelZoom={false}
        className="h-full w-full"
        attributionControl
      >
        <TileLayer
          url={import.meta.env.VITE_MAP_TILE_URL || DEFAULT_TILE_URL}
          attribution={ATTRIBUTION}
        />
        <FitToSites sites={sites} />
        {sites.map((site) => (
          <Circle
            key={`circle-${site.id}`}
            center={[site.latitude, site.longitude]}
            radius={site.radiusMeters}
            pathOptions={
              site.isActive === false
                ? INACTIVE_PATH_OPTIONS
                : RADIUS_PATH_OPTIONS
            }
            interactive={false}
          />
        ))}
        {sites.map((site) => (
          <Marker
            key={`pin-${site.id}`}
            position={[site.latitude, site.longitude]}
            icon={markerIcon}
            opacity={site.isActive === false ? 0.6 : 1}
          >
            <Tooltip direction="top" offset={[0, -36]}>
              {site.label}
            </Tooltip>
          </Marker>
        ))}
      </MapContainer>
    </div>
  )
}
