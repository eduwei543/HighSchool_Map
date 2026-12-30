/* =========================================================
   雲嘉地區高中職免試入學地圖 - 前端邏輯
   使用 Vanilla JS + Leaflet（免 API Key、支援 file:// 直接開啟）
   ========================================================= */

(function () {
  "use strict";

  const origin = window.ORIGIN_DATA;
  const allSchools = Array.isArray(window.SCHOOLS_DATA) ? window.SCHOOLS_DATA : [];

  if (!origin) {
    console.error("找不到 ORIGIN_DATA，請確認 schools.js 已正確載入。");
    return;
  }

  // ---------- 工具函式 ----------

  /**
   * 使用 Haversine 公式計算兩點間直線距離（公里）
   */
  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) *
        Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  /**
   * 估算行車通勤時間（分鐘）
   * 以道路繞行係數 1.28、鄉鎮/市區綜合平均車速 38 km/h 估算
   */
  function estimateDriveMinutes(straightKm) {
    const roadKm = straightKm * 1.28;
    const minutes = Math.max(3, Math.round((roadKm / 38) * 60));
    return minutes;
  }

  /**
   * HTML 跳脫函式，避免 XSS 風險
   */
  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /**
   * 依公私立與類型回傳視覺分類資訊
   */
  function getCategoryInfo(school) {
    if (school.ownership === "私立") {
      return {
        key: "private",
        cardClass: "cat-private",
        badgeClass: "badge-private",
        markerClass: "marker-private",
        shortMark: "私",
        label: "私立高中職",
      };
    }
    if (school.primaryCategory === "技術型") {
      return {
        key: "public-vocational",
        cardClass: "cat-public-vocational",
        badgeClass: "badge-public-vocational",
        markerClass: "marker-public-vocational",
        shortMark: "職",
        label: "公立高職",
      };
    }
    return {
      key: "public-general",
      cardClass: "cat-public-general",
      badgeClass: "badge-public-general",
      markerClass: "marker-public-general",
      shortMark: "高",
      label: "公立高中",
    };
  }

  /**
   * 產生 Google Maps 路線規劃連結（起點固定為水林國中）
   */
  function buildGoogleMapsRouteUrl(school) {
    const params = new URLSearchParams({
      api: "1",
      origin: `${origin.lat},${origin.lon}`,
      destination: `${school.lat},${school.lon}`,
      travelmode: "driving",
    });
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }

  // 預先計算每所學校與水林國中的距離與估算通勤時間
  const enrichedSchools = allSchools.map((s) => {
    const distanceKm = haversineKm(origin.lat, origin.lon, s.lat, s.lon);
    const estMinutes = estimateDriveMinutes(distanceKm);
    return {
      ...s,
      distanceKm,
      estMinutes,
      cat: getCategoryInfo(s),
    };
  });

  // ---------- 初始化 Leaflet 地圖 ----------
  const map = L.map("map", {
    zoomControl: true,
    scrollWheelZoom: true,
  }).setView([origin.lat, origin.lon], 11);

  // 預設底圖：超精簡「彩色行政區簡圖」（純向量 GeoJSON，柔美粉彩分色、只顯示縣市鄉鎮與學校相對位置、免連線）
  const countyFillColors = {
    雲林縣: "#e0f2fe", // 淡天藍
    嘉義縣: "#dcfce7", // 淡鼠尾草綠
    嘉義市: "#fef3c7", // 淡奶油黃
  };

  const pastelRegionLayer = L.layerGroup();

  if (window.TOWNSHIPS_GEOJSON) {
    L.geoJSON(window.TOWNSHIPS_GEOJSON, {
      interactive: false,
      style: (feature) => {
        const p = feature.properties;
        if (!p.isTarget) {
          return {
            fillColor: "#f1f5f9",
            fillOpacity: 1,
            color: "#cbd5e1",
            weight: 1,
          };
        }
        return {
          fillColor: countyFillColors[p.county] || "#f8fafc",
          fillOpacity: 1,
          color: p.county === "嘉義市" ? "#d97706" : "#64748b",
          weight: p.county === "嘉義市" ? 2 : 1.2,
        };
      },
    }).addTo(pastelRegionLayer);
  }

  if (Array.isArray(window.TOWNSHIP_LABELS)) {
    window.TOWNSHIP_LABELS.forEach((lb) => {
      const isCity = lb.county === "嘉義市";
      const isOriginTown = lb.county === origin.county && lb.town === origin.district;
      const cls = [
        "township-label",
        isCity ? "is-city" : "",
        isOriginTown ? "is-origin-town" : "",
      ]
        .filter(Boolean)
        .join(" ");

      L.marker([lb.lat, lb.lon], {
        interactive: false,
        icon: L.divIcon({
          className: cls,
          html: `<span>${escapeHtml(lb.town)}</span>`,
          iconSize: [72, 22],
          iconAnchor: [36, 11],
        }),
      }).addTo(pastelRegionLayer);
    });
  }

  // 備選線上底圖：內政部國土測繪中心詳細道路圖與衛星影像
  const nlscEmap = L.tileLayer(
    "https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}",
    {
      maxZoom: 19,
      minZoom: 7,
      attribution: '&copy; <a href="https://maps.nlsc.gov.tw/">內政部國土測繪中心</a>',
    }
  );

  const nlscPhoto = L.tileLayer(
    "https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/GoogleMapsCompatible/{z}/{y}/{x}",
    {
      maxZoom: 19,
      minZoom: 7,
      attribution: '&copy; <a href="https://maps.nlsc.gov.tw/">內政部國土測繪中心</a>（正射影像）',
    }
  );

  pastelRegionLayer.addTo(map);

  // 同心距離圈（以水林國中為中心：10 / 20 / 30 公里）
  const distanceRingsLayer = L.layerGroup().addTo(map);
  [10, 20, 30].forEach((km) => {
    L.circle([origin.lat, origin.lon], {
      radius: km * 1000,
      color: "#475569",
      weight: 1.5,
      dashArray: "6, 6",
      fill: false,
      opacity: 0.72,
      interactive: false,
    }).addTo(distanceRingsLayer);

    // 在正北方放上乾淨的距離標籤
    const latOffset = km / 111.32;
    L.marker([origin.lat + latOffset, origin.lon], {
      interactive: false,
      icon: L.divIcon({
        className: "distance-ring-label",
        html: `<span>${km} km</span>`,
        iconSize: [52, 20],
        iconAnchor: [26, 10],
      }),
    }).addTo(distanceRingsLayer);
  });

  L.control
    .layers(
      {
        "彩色行政區簡圖（推薦）": pastelRegionLayer,
        "詳細道路地圖": nlscEmap,
        "衛星正射影像": nlscPhoto,
      },
      {
        "顯示距離圈 (10/20/30 km)": distanceRingsLayer,
      },
      { position: "topright", collapsed: true }
    )
    .addTo(map);

  // 水林國中固定出發點標記
  const originIcon = L.divIcon({
    className: "school-marker-icon",
    html: '<div class="marker-pin marker-origin" title="水林國中">起</div>',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
  });

  const originMarker = L.marker([origin.lat, origin.lon], {
    icon: originIcon,
    zIndexOffset: 1000,
  }).addTo(map);

  originMarker.bindTooltip("起點：水林國中", {
    direction: "top",
    offset: [0, -18],
  });

  originMarker.bindPopup(`
    <div>
      <h3 class="popup-title">${escapeHtml(origin.name)}</h3>
      <div class="popup-badges">
        <span class="badge" style="background:#ede9fe;color:#4c1d95;">固定出發點</span>
        <span class="badge">${escapeHtml(origin.county)}${escapeHtml(origin.district)}</span>
      </div>
      <ul class="popup-info">
        <li><strong>地址：</strong>${escapeHtml(origin.address)}</li>
        <li><strong>電話：</strong>${escapeHtml(origin.phone)}</li>
      </ul>
      <div class="popup-actions">
        <a class="popup-btn popup-btn-web" href="${escapeHtml(origin.website)}" target="_blank" rel="noopener noreferrer">開啟校網</a>
      </div>
    </div>
  `);

  const markersLayer = L.layerGroup().addTo(map);
  const markerById = new Map();
  let connectionLine = null;
  let selectedSchoolId = null;

  // ---------- DOM 元素 ----------
  const originLabelEl = document.getElementById("origin-label");
  const searchInput = document.getElementById("search-input");
  const countySelect = document.getElementById("filter-county");
  const ownershipSelect = document.getElementById("filter-ownership");
  const typeSelect = document.getElementById("filter-type");
  const sortSelect = document.getElementById("sort-by");
  const resultCountEl = document.getElementById("result-count");
  const schoolListEl = document.getElementById("school-list");
  const btnFitAll = document.getElementById("btn-fit-all");
  const btnFocusOrigin = document.getElementById("btn-focus-origin");
  const btnResetFilters = document.getElementById("btn-reset-filters");
  const countyQuickBtns = document.querySelectorAll(".btn-chip[data-county]");

  const appLayoutEl = document.getElementById("app-layout");
  const btnToggleSidebar = document.getElementById("btn-toggle-sidebar");
  const deptChips = document.querySelectorAll(".dept-chip[data-dept-query]");
  let activeDeptQuery = "";

  /**
   * 同步頁首快速縣市按鈕與左側縣市下拉選單的選取狀態
   */
  function syncHeaderCountyButtons() {
    const activeCounty = countySelect.value;
    countyQuickBtns.forEach((btn) => {
      const isMatch = btn.dataset.county === activeCounty;
      btn.classList.toggle("is-active", isMatch);
      btn.setAttribute("aria-pressed", String(isMatch));
    });
    const isAll = activeCounty === "all";
    btnFitAll.classList.toggle("is-active", isAll);
    btnFitAll.setAttribute("aria-pressed", String(isAll));
  }

  originLabelEl.textContent = origin.name;

  // ---------- 建立學校 Popup HTML ----------
  function buildPopupHtml(school) {
    const typeBadges = school.types
      .map((t) => `<span class="badge">${escapeHtml(t)}</span>`)
      .join("");

    const deptTags = school.departments
      .map((d) => `<span class="dept-tag">${escapeHtml(d)}</span>`)
      .join("");

    const routeUrl = buildGoogleMapsRouteUrl(school);
    const websiteBtn = school.website
      ? `<a class="popup-btn popup-btn-web" href="${escapeHtml(school.website)}" target="_blank" rel="noopener noreferrer">學校官網</a>`
      : "";

    const noteHtml = school.note
      ? `<p class="popup-note">備註：${escapeHtml(school.note)}</p>`
      : "";

    return `
      <div>
        <h3 class="popup-title">${escapeHtml(school.name)}</h3>
        <div class="popup-badges">
          <span class="badge ${school.cat.badgeClass}">${escapeHtml(school.ownership)}</span>
          <span class="badge">${escapeHtml(school.county)}${escapeHtml(school.district)}</span>
          ${typeBadges}
        </div>
        <div class="popup-distance-box">
          距水林國中直線約 ${school.distanceKm.toFixed(1)} 公里 ｜ 預估車程約 ${school.estMinutes} 分鐘
        </div>
        <ul class="popup-info">
          <li><strong>地址：</strong>${escapeHtml(school.address)}</li>
          <li><strong>電話：</strong>${escapeHtml(school.phone)}</li>
        </ul>
        <p class="popup-depts-title">開設科別／學程：</p>
        <div class="popup-dept-tags">${deptTags}</div>
        <div class="popup-actions">
          <a class="popup-btn popup-btn-route" href="${escapeHtml(routeUrl)}" target="_blank" rel="noopener noreferrer">Google Maps 路線</a>
          ${websiteBtn}
        </div>
        ${noteHtml}
      </div>
    `;
  }

  // ---------- 選取學校並繪製連線 ----------
  function highlightSchool(school, shouldPan) {
    selectedSchoolId = school.id;

    // 更新左側清單選取狀態
    const cards = schoolListEl.querySelectorAll(".school-card");
    cards.forEach((card) => {
      card.classList.toggle("is-selected", card.dataset.schoolId === school.id);
    });

    // 繪製水林國中 → 該校虛線
    if (connectionLine) {
      map.removeLayer(connectionLine);
    }
    connectionLine = L.polyline(
      [
        [origin.lat, origin.lon],
        [school.lat, school.lon],
      ],
      {
        color: "#5b21b6",
        weight: 3,
        dashArray: "8, 8",
        opacity: 0.85,
      }
    ).addTo(map);

    const marker = markerById.get(school.id);
    if (marker) {
      if (shouldPan) {
        map.flyTo([school.lat, school.lon], Math.max(map.getZoom(), 13), {
          duration: 0.5,
        });
      }
      marker.openPopup();
    }
  }

  // ---------- 篩選與排序 ----------
  function getFilteredSchools() {
    const keyword = searchInput.value.trim().toLowerCase();
    const county = countySelect.value;
    const ownership = ownershipSelect.value;
    const type = typeSelect.value;
    const sortBy = sortSelect.value;

    const filtered = enrichedSchools.filter((s) => {
      if (county !== "all" && s.county !== county) return false;
      if (ownership !== "all" && s.ownership !== ownership) return false;
      if (type !== "all" && !s.types.includes(type)) return false;

      if (activeDeptQuery) {
        const terms = activeDeptQuery.split("|");
        const deptText = s.departments.join(" ");
        if (!terms.some((term) => deptText.includes(term))) return false;
      }

      if (keyword) {
        const haystack = [
          s.name,
          s.county,
          s.district,
          s.address,
          s.ownership,
          s.types.join(" "),
          s.departments.join(" "),
          s.note || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    });

    if (sortBy === "distance") {
      filtered.sort((a, b) => a.distanceKm - b.distanceKm);
    } else {
      const countyOrder = { 雲林縣: 1, 嘉義縣: 2, 嘉義市: 3 };
      filtered.sort((a, b) => {
        const diff = (countyOrder[a.county] || 9) - (countyOrder[b.county] || 9);
        if (diff !== 0) return diff;
        return a.name.localeCompare(b.name, "zh-Hant");
      });
    }

    return filtered;
  }

  // ---------- 重新繪製清單與地圖標記 ----------
  function render() {
    const schools = getFilteredSchools();

    resultCountEl.textContent = `共找到 ${schools.length} 所學校（總計 ${enrichedSchools.length} 所）`;

    // 清空舊標記與清單
    markersLayer.clearLayers();
    markerById.clear();
    schoolListEl.innerHTML = "";

    if (schools.length === 0) {
      schoolListEl.innerHTML = `
        <div class="empty-state">
          <p>找不到符合條件的學校。</p>
          <p>請試著放寬篩選條件，或清除搜尋關鍵字。</p>
        </div>
      `;
      if (connectionLine) {
        map.removeLayer(connectionLine);
        connectionLine = null;
      }
      return;
    }

    const fragment = document.createDocumentFragment();

    schools.forEach((school) => {
      // 地圖標記
      const icon = L.divIcon({
        className: "school-marker-icon",
        html: `<div class="marker-pin ${school.cat.markerClass}">${escapeHtml(school.cat.shortMark)}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14],
      });

      const marker = L.marker([school.lat, school.lon], { icon }).addTo(markersLayer);
      marker.bindTooltip(`${school.name}（${school.distanceKm.toFixed(1)} km）`, {
        direction: "top",
        offset: [0, -14],
      });
      marker.bindPopup(buildPopupHtml(school), { maxWidth: 360 });
      marker.on("click", () => {
        highlightSchool(school, false);
        const card = schoolListEl.querySelector(`[data-school-id="${school.id}"]`);
        if (card) {
          card.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      });
      markerById.set(school.id, marker);

      // 左側卡片
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `school-card ${school.cat.cardClass}`;
      if (school.id === selectedSchoolId) {
        btn.classList.add("is-selected");
      }
      btn.dataset.schoolId = school.id;

      const typeBadges = school.types
        .map((t) => `<span class="badge">${escapeHtml(t)}</span>`)
        .join("");

      btn.innerHTML = `
        <div class="card-header">
          <h3 class="card-title">${escapeHtml(school.name)}</h3>
          <span class="card-distance">${school.distanceKm.toFixed(1)} km</span>
        </div>
        <div class="card-badges">
          <span class="badge ${school.cat.badgeClass}">${escapeHtml(school.ownership)}</span>
          <span class="badge">${escapeHtml(school.county)}${escapeHtml(school.district)}</span>
          ${typeBadges}
        </div>
        <p class="card-meta">預估車程約 ${school.estMinutes} 分鐘 ｜ ${escapeHtml(school.address)}</p>
        <p class="card-depts">科別：${escapeHtml(school.departments.join("、"))}</p>
      `;

      btn.addEventListener("click", () => {
        highlightSchool(school, true);
      });

      fragment.appendChild(btn);
    });

    schoolListEl.appendChild(fragment);
    requestAnimationFrame(applyMarkerAntiOverlap);
  }

  /**
   * 輕量像素防重疊（不改變學校真實經緯度，只對目前縮放層級下距離過近的圖標做微小推開）
   * 虛線與 Google Maps 路線仍使用真實座標
   */
  function applyMarkerAntiOverlap() {
    const minDistPx = 27;
    const entries = [];
    markerById.forEach((marker, id) => {
      const school = enrichedSchools.find((s) => s.id === id);
      if (!school) return;
      const pt = map.latLngToContainerPoint([school.lat, school.lon]);
      entries.push({ marker, x: pt.x, y: pt.y, ox: pt.x, oy: pt.y });
    });

    // 進行 6 次簡易推斥疊代，讓嘉義市、北港、斗六等密集學校不彼此蓋住
    for (let iter = 0; iter < 6; iter++) {
      for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
          const a = entries[i];
          const b = entries[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let dist = Math.hypot(dx, dy);
          if (dist < minDistPx) {
            if (dist < 0.01) {
              const angle = ((i + j) * 1.1) % (Math.PI * 2);
              dx = Math.cos(angle);
              dy = Math.sin(angle);
              dist = 1;
            }
            const push = (minDistPx - dist) * 0.52;
            const nx = dx / dist;
            const ny = dy / dist;
            a.x -= nx * push;
            a.y -= ny * push;
            b.x += nx * push;
            b.y += ny * push;
          }
        }
      }
    }

    entries.forEach((e) => {
      const el = e.marker.getElement();
      if (!el) return;
      const pin = el.querySelector(".marker-pin");
      if (!pin) return;
      const shiftX = Math.round(e.x - e.ox);
      const shiftY = Math.round(e.y - e.oy);
      if (Math.abs(shiftX) <= 1 && Math.abs(shiftY) <= 1) {
        pin.style.transform = "";
      } else {
        pin.style.transform = `translate(${shiftX}px, ${shiftY}px)`;
      }
    });
  }

  map.on("zoomend", applyMarkerAntiOverlap);

  // ---------- 縮放顯示符合條件的標記（平滑轉場） ----------
  function fitAllVisibleSchools() {
    const coords = [];
    // 只有「全部縣市」時把水林國中一併納入總覽；單一縣市（如嘉義市）時直接聚焦該縣市學校群
    if (countySelect.value === "all") {
      coords.push([origin.lat, origin.lon]);
    }
    markerById.forEach((marker) => {
      const ll = marker.getLatLng();
      coords.push([ll.lat, ll.lng]);
    });
    if (coords.length > 1) {
      const bounds = L.latLngBounds(coords);
      map.flyToBounds(bounds, {
        padding: [40, 40],
        maxZoom: 14,
        duration: 0.65,
      });
    } else if (coords.length === 1) {
      map.flyTo(coords[0], 13, { duration: 0.55 });
    } else {
      map.flyTo([origin.lat, origin.lon], 12, { duration: 0.55 });
    }
  }

  // ---------- 事件監聽 ----------
  searchInput.addEventListener("input", render);
  countySelect.addEventListener("change", () => {
    syncHeaderCountyButtons();
    render();
    fitAllVisibleSchools();
  });
  ownershipSelect.addEventListener("change", render);
  typeSelect.addEventListener("change", render);
  sortSelect.addEventListener("change", render);

  countyQuickBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      countySelect.value = btn.dataset.county;
      syncHeaderCountyButtons();
      render();
      fitAllVisibleSchools();
    });
  });

  deptChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      activeDeptQuery = chip.dataset.deptQuery || "";
      deptChips.forEach((c) => {
        const active = c === chip;
        c.classList.toggle("is-active", active);
        c.setAttribute("aria-pressed", String(active));
      });
      render();
      fitAllVisibleSchools();
    });
  });

  if (btnToggleSidebar && appLayoutEl) {
    btnToggleSidebar.addEventListener("click", () => {
      const collapsed = appLayoutEl.classList.toggle("is-sidebar-collapsed");
      btnToggleSidebar.setAttribute("aria-expanded", String(!collapsed));
      btnToggleSidebar.textContent = collapsed ? "▶ 展開清單" : "◀ 收合清單";
      // 等側邊欄動畫完成後重算地圖尺寸，避免邊緣底圖未補齊
      setTimeout(() => {
        map.invalidateSize();
        applyMarkerAntiOverlap();
      }, 280);
    });
  }

  btnFitAll.addEventListener("click", () => {
    countySelect.value = "all";
    syncHeaderCountyButtons();
    render();
    fitAllVisibleSchools();
  });

  btnFocusOrigin.addEventListener("click", () => {
    map.flyTo([origin.lat, origin.lon], 13, { duration: 0.5 });
    originMarker.openPopup();
  });

  btnResetFilters.addEventListener("click", () => {
    searchInput.value = "";
    activeDeptQuery = "";
    deptChips.forEach((c) => {
      const isDefault = c.dataset.deptQuery === "";
      c.classList.toggle("is-active", isDefault);
      c.setAttribute("aria-pressed", String(isDefault));
    });
    countySelect.value = "all";
    ownershipSelect.value = "all";
    typeSelect.value = "all";
    sortSelect.value = "distance";
    syncHeaderCountyButtons();
    render();
    fitAllVisibleSchools();
  });

  // ---------- 初次載入 ----------
  syncHeaderCountyButtons();
  render();
  fitAllVisibleSchools();
})();
