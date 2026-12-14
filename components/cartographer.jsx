'use client'
import { useEffect, useMemo, useState } from 'react'
import MapComponent from './map'
import { combineLayers, getConsts, getMaps, isMobile, hardwareCheck, localSet, USER_LOCATION_ID_START, useStore, passesFilters } from '@/lib/utils'
import Map from '@vis.gl/react-maplibre'
import Controls from './controls.jsx'
import Editor from './editor'
import { useRouter, useSearchParams } from 'next/navigation'
import { devFixtures } from '@/lib/devFixtures'

import RBush from 'rbush'
// allows for local editing
const GEO_EDIT = (false && process.env.NEXT_PUBLIC_URL === "http://192.168.0.16:3000")

export default function Cartographer({ name, data: rawData, uuid, remoteConfig, iconIndex }) {
  const CONFIG = getConsts(name)
  const [crashed, setCrashed] = useState() // crash reloading
  const [size, setSize] = useState()
  const [combined, setCombined] = useState()
  const [groups, setGroups] = useState()
  const [config, setConfig] = useState()
  const params = useSearchParams()
  const router = useRouter()
  const mobile = isMobile()
  CONFIG.VIEW.zoom = params.get("z") || CONFIG.VIEW.zoom
  CONFIG.VIEW.longitude = params.get("lng") || CONFIG.VIEW.longitude
  CONFIG.VIEW.latitude = params.get("lat") || CONFIG.VIEW.latitude
  const locked = params.get("locked") === "1"
  // dev only, ?fixtures=1 adds edge case features (see lib/devFixtures.js)
  // read once, since a first visit rewrites the URL to ?id=<new map> and drops it
  const [fixtures] = useState(() => process.env.NODE_ENV === "development" && !!params.get("fixtures"))
  const data = useMemo(() => {
    if (!fixtures) return rawData
    return { ...rawData, features: [...rawData.features, ...devFixtures(CONFIG)] }
  }, [rawData, fixtures])
  const showControls = params.get("controls") !== "0" && !mobile && !uuid && !locked && !params.get("preview")
  const showEditor = params.get("editor") !== "0" && !mobile && !uuid && !locked && !params.get("preview")

  useEffect(() => {
    if ((name === "warhammer") && process.env.NEXT_PUBLIC_URL !== "http://192.168.0.16:3000" && process.env.NEXT_PUBLIC_URL !== "http://localhost:3000") window.alert(`The ${name} map is still in an unfinished state. Follow on itch.io or GitHub for updates.`)
    if ((name === "coc") && process.env.NEXT_PUBLIC_URL !== "http://192.168.0.16:3000" && process.env.NEXT_PUBLIC_URL !== "http://localhost:3000") window.alert(`The ${name} map is still in an unfinished state. Follow on itch.io or GitHub for updates.`)
    if ((name === "deltagreen") && process.env.NEXT_PUBLIC_URL !== "http://192.168.0.16:3000" && process.env.NEXT_PUBLIC_URL !== "http://localhost:3000") window.alert(`The ${name} map is still in an unfinished state. Follow on itch.io or GitHub for updates.`)
    hardwareCheck()
  }, [])
  // a locked map can't be dragged, so drop MapLibre's grab cursor (see global.css)
  useEffect(() => {
    document.documentElement.classList.toggle("map-locked", locked)
    return () => document.documentElement.classList.remove("map-locked")
  }, [locked])

  useEffect(() => {
    // set size
    if (params.get("width") && params.get("height")) {
      setSize({ width: Number(params.get("width")), height: Number(params.get("height")) })
    } else {
      setSize({ width: window.innerWidth, height: window.innerHeight })
    }

    const handleResize = () => setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', handleResize);

    (async () => {
      if (remoteConfig) {
        console.log("remote config, skip local map read")
        // screenshot or plain remote
        let config = { ...CONFIG, ...remoteConfig, VIEW: { ...CONFIG.VIEW, ...remoteConfig.VIEW } }
        if (params.get('img') === "1") {
          config.VIEW.zoom = params.get("z")
          config.VIEW.longitude = params.get("lng")
          config.VIEW.latitude = params.get("lat")
        }
        setupMap(config, data)
        return
      }

      if (params.get("id") === "foundry") {
        await fetch(`/api/v1/map/${params.get("uuid")}`)
          .then(res => res.json())
          .then(res => {
            // console.log("remote map pull", res)
            if (res.error) {
              window.parent.postMessage({
                type: 'error',
                message: res.error,
              }, '*')
            } else {
              if (res.geojson.type !== "FeatureCollection") {
                window.parent.postMessage({
                  type: 'error',
                  message: res.error,
                }, '*')
                return
              }

              getMaps().then(maps => {
                localSet("maps", {
                  ...maps, [`${params.get("map")}-foundry`]: {
                    geojson: res.geojson,
                    name: `temporary foundry ${params.get("map")} map`,
                    updated: Date.now(),
                    id: Date.now(),
                    map: params.get("map"),
                    meta: res.meta || {},
                    config: res.config || {},
                  }
                })
              })
              const filtersParam = params.get("filters") === "0" ? "&filters=0" : ""
              router.replace(`/${name}?id=${params.get("uuid")}&hamburger=0&search=0&link=foundry&secret=${params.get("secret")}${filtersParam}`)
            }
          })
          .catch(message => {
            window.parent.postMessage({
              type: 'error',
              message,
            }, '*');
          })
      }
      const maps = await getMaps()
      const map = maps[name + "-" + params.get("id")]

      // console.log("remote map", map, "set the config", { ...CONFIG, ...map.config }, "source", CONFIG, "mine", map.config)

      if (!map || !params.get("id")) {
        console.log("map not found or new map, skip local map read")
        setupMap(CONFIG, data)
        return
      }
      // console.log("read local map", map)
      let id = USER_LOCATION_ID_START
      map.geojson.features.forEach(f => {
        f.properties.userCreated = true
        f.id = id++
        if (params.get("preview")) {
          Object.keys(f.properties).forEach(key => {
            if (f.properties[key] === "") {
              delete f.properties[key];
            }
          });
        }
      })

      // TODO: likely a race condition
      const combined = combineLayers([map.geojson, data])
      if (params.get("preview")) {
        setCombined(combined)
      } else {
        setCombined(null)
      }
      setupMap({ ...CONFIG, ...map.config, VIEW: { ...CONFIG.VIEW, ...map.config.VIEW } }, combined || data)
    })()

    // cleanup
    return () => window.removeEventListener('resize', handleResize)
  }, [params])

  function setupMap(config, data) {
    if (config.STYLE?.sprite !== "https://raw.githubusercontent.com/CodaBool/stargazer/refs/heads/main/public/sprite/watercolor/combined" && config.STYLE?.sprite !== "https://raw.githubusercontent.com/CodaBool/stargazer/refs/heads/main/public/sprite/toner/combined" && config.STYLE?.sprite) {
      config.STYLE.sprite = `https://raw.githubusercontent.com/CodaBool/stargazer/refs/heads/main/public/sprite/${name}/spritesheet`
    }
    console.log("maxBounds", config.VIEW.maxBounds)

    if (config.VIEW.maxBounds?.length === 0) {
      delete config.VIEW.maxBounds
    }

    // ?filters=0 is the GM view: FILTERS (default hides hidden: "true") is ignored
    if (params.get("filters") === "0") {
      config = { ...config, FILTERS: [] }
    }

    setConfig(config)
    // console.log("writing", config)
    // what's better than 2 race conditions...3!
    const index = new RBush()
    // filtered features stay out of the nearby group, so they don't leak into the drawer
    const features = data.features.filter(f =>
      f.geometry?.type === "Point" && f.properties.type !== "text" && passesFilters(f.properties, config.FILTERS)
    ).map(f => ({
      minX: f.geometry.coordinates[0],
      minY: f.geometry.coordinates[1],
      maxX: f.geometry.coordinates[0],
      maxY: f.geometry.coordinates[1],
      feature: f,
    }))
    index.load(features)
    setGroups(index)
  }

  if (!size || !config || !groups) {
    return (
      <div className="flex items-center justify-center min-h-[80vh]">
        <div className="animate-spin inline-block w-8 h-8 border-4 border-current border-t-transparent text-indigo-900 rounded-full" />
      </div>
    )
  }

  return (
    <>
      <Map
        id="map"
        key={crashed}
        dragRotate={!locked}
        keyboard={!locked}
        touchPitch={!locked}
        scrollZoom={!locked}
        touchZoomRotate={!locked}
        pitchWithRotate={!locked}
        dragPan={!locked}
        doubleClickZoom={!locked}
        attributionControl={false}
        initialViewState={{
          ...config.VIEW,
          // renderWorldCopies: false
        }}
        maxZoom={config.MAX_ZOOM}
        minZoom={config.MIN_ZOOM}
        style={{ width: size.width, height: size.height }}
        mapStyle={config.STYLE}
        pixelRatio={2}
      // good to view what kind of distortion is happening
      // projection="vertical-perspective"
      // projection="globe"
      // projection={config.IS_GALAXY === false ? "mercator" : "globe"}
      >
        <MapComponent locationGroups={groups} width={size.width} height={size.height} name={name} data={combined || data} mobile={mobile} params={params} locked={locked} setCrashed={setCrashed} {...config} GEO_EDIT={GEO_EDIT} uuid={uuid} />
        {showControls && <Controls name={name} params={params} setSize={setSize} TYPES={config.TYPES} GEO_EDIT={GEO_EDIT} />}
      </Map>
      {showEditor && <Editor mapName={name} params={params} TYPES={config.TYPES} data={data} GEO_EDIT={GEO_EDIT} iconIndex={iconIndex} IS_GALAXY={config.IS_GALAXY} />}
      <div style={{ width: size.width, height: size.height, background: `radial-gradient(${config.BG})`, zIndex: -1, top: 0, position: "absolute" }}></div>
    </>
  )
}
