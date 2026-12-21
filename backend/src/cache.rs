//! Large-dataset cache and plugin settings.
//!
//! The sidecar never talks to the database. Pages fetched by the UI through
//! `host.data:read` are appended here and cached under `<root>/datasets/<id>/` as
//! chunked JSON pages so they can be re-read, sliced or downsampled without
//! keeping 100k+ points inside the chart document or the frontend.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

static ID_COUNTER: AtomicU64 = AtomicU64::new(0);

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn new_dataset_id() -> String {
    format!("ds{:x}{:x}", now_ms(), ID_COUNTER.fetch_add(1, Ordering::Relaxed))
}

pub fn clean_id(id: &str) -> Result<(), String> {
    if id.is_empty() || id.len() > 80 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err(format!("非法数据集标识: {id}"));
    }
    Ok(())
}

fn write_json(path: &Path, value: &Value) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }
    let bytes = serde_json::to_vec(&value).map_err(|e| format!("序列化失败: {e}"))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, &bytes).map_err(|e| format!("写入失败: {e}"))?;
    fs::rename(&tmp, path).map_err(|e| format!("保存失败: {e}"))?;
    Ok(())
}

fn read_json(path: &Path) -> Result<Value, String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("读取失败: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("解析失败: {e}"))
}

fn dir_size(path: &Path) -> u64 {
    let mut total = 0u64;
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                total += dir_size(&p);
            } else if let Ok(meta) = entry.metadata() {
                total += meta.len();
            }
        }
    }
    total
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub page_size: u64,
    pub concurrency: u64,
    pub per_series_points: u64,
    pub total_points: u64,
    /// Raw rendering limit in points (0 = unlimited, not recommended).
    pub raw_limit: u64,
    /// Above this row count the UI suggests SQL-side aggregation first.
    pub large_prompt_threshold: u64,
    pub max_fetch_rows: u64,
    pub cache_limit_mb: u64,
    pub cache_raw: bool,
    pub progressive: bool,
    pub default_mode: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            page_size: 2000,
            concurrency: 2,
            per_series_points: 3000,
            total_points: 20000,
            raw_limit: 50000,
            large_prompt_threshold: 50000,
            max_fetch_rows: 1_000_000,
            cache_limit_mb: 200,
            cache_raw: true,
            progressive: true,
            default_mode: "downsample".to_string(),
        }
    }
}

impl Settings {
    fn clamped(self) -> Self {
        Self {
            page_size: self.page_size.clamp(500, 5000),
            concurrency: self.concurrency.clamp(1, 4),
            per_series_points: self.per_series_points.clamp(500, 10000),
            total_points: self.total_points.clamp(2000, 100000),
            raw_limit: self.raw_limit.min(1_000_000),
            large_prompt_threshold: self.large_prompt_threshold.clamp(5000, 10_000_000),
            max_fetch_rows: self.max_fetch_rows.clamp(1000, 10_000_000),
            cache_limit_mb: self.cache_limit_mb.clamp(10, 102400),
            cache_raw: self.cache_raw,
            progressive: self.progressive,
            default_mode: if self.default_mode == "raw" { "raw".to_string() } else { "downsample".to_string() },
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct DatasetMeta {
    pub id: String,
    pub name: String,
    pub created_at: u64,
    pub updated_at: u64,
    pub total_rows: Option<u64>,
    pub fetched_count: u64,
    pub page_size: u64,
    pub pages: u32,
    pub x_field: String,
    pub y_field: String,
    pub strategy: String,
    pub done: bool,
    /// Opaque last key for keyset pagination (echoed back to the UI).
    pub cursor: Value,
    /// Last access timestamp, used for LRU eviction.
    pub score: u64,
}

impl Default for DatasetMeta {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: String::new(),
            created_at: 0,
            updated_at: 0,
            total_rows: None,
            fetched_count: 0,
            page_size: 2000,
            pages: 0,
            x_field: String::new(),
            y_field: String::new(),
            strategy: "offset".to_string(),
            done: false,
            cursor: Value::Null,
            score: 0,
        }
    }
}

pub struct DatasetCache {
    root: PathBuf,
    lock: Mutex<()>,
}

fn opt_str(params: &Value, key: &str) -> Option<String> {
    params.get(key).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).map(str::to_string)
}

impl DatasetCache {
    pub fn new(root: PathBuf) -> Self {
        Self { root, lock: Mutex::new(()) }
    }

    fn datasets_dir(&self) -> PathBuf {
        self.root.join("datasets")
    }
    fn dataset_dir(&self, id: &str) -> PathBuf {
        self.datasets_dir().join(id)
    }
    fn meta_path(&self, id: &str) -> PathBuf {
        self.dataset_dir(id).join("meta.json")
    }
    fn pages_dir(&self, id: &str) -> PathBuf {
        self.dataset_dir(id).join("pages")
    }
    fn settings_path(&self) -> PathBuf {
        self.root.join("settings.json")
    }

    // -------------------------------------------------------------- settings

    pub fn get_settings(&self) -> Settings {
        let path = self.settings_path();
        if let Ok(value) = read_json(&path) {
            if let Ok(settings) = serde_json::from_value::<Settings>(value) {
                return settings.clamped();
            }
        }
        Settings::default()
    }

    pub fn save_settings(&self, incoming: &Value) -> Result<Settings, String> {
        let _g = self.lock.lock().unwrap();
        let mut current = serde_json::to_value(self.get_settings()).map_err(|e| e.to_string())?;
        if let (Some(dst), Some(src)) = (current.as_object_mut(), incoming.as_object()) {
            for key in [
                "pageSize",
                "concurrency",
                "perSeriesPoints",
                "totalPoints",
                "rawLimit",
                "largePromptThreshold",
                "maxFetchRows",
                "cacheLimitMb",
                "cacheRaw",
                "progressive",
                "defaultMode",
            ] {
                if let Some(v) = src.get(key) {
                    dst.insert(key.to_string(), v.clone());
                }
            }
        }
        let settings = serde_json::from_value::<Settings>(current)
            .map_err(|e| format!("设置格式不正确: {e}"))?
            .clamped();
        write_json(&self.settings_path(), &serde_json::to_value(&settings).map_err(|e| e.to_string())?)?;
        Ok(settings)
    }

    // -------------------------------------------------------------- datasets

    pub fn create(&self, params: &Value) -> Result<Value, String> {
        let _g = self.lock.lock().unwrap();
        let settings = self.get_settings();
        let id = new_dataset_id();
        let now = now_ms();
        let columns: Vec<String> = params
            .get("columns")
            .and_then(Value::as_array)
            .map(|arr| arr.iter().filter_map(|v| v.as_str().map(str::to_string)).collect())
            .unwrap_or_default();
        let meta = DatasetMeta {
            id: id.clone(),
            name: opt_str(params, "name").unwrap_or_else(|| "数据集".to_string()),
            created_at: now,
            updated_at: now,
            total_rows: params.get("totalRows").and_then(Value::as_u64),
            fetched_count: 0,
            page_size: params.get("pageSize").and_then(Value::as_u64).unwrap_or(settings.page_size).clamp(1, 5000),
            pages: 0,
            x_field: opt_str(params, "xField").unwrap_or_default(),
            y_field: opt_str(params, "yField").unwrap_or_default(),
            strategy: opt_str(params, "strategy").unwrap_or_else(|| "offset".to_string()),
            done: false,
            cursor: Value::Null,
            score: now,
        };
        fs::create_dir_all(self.pages_dir(&id)).map_err(|e| format!("创建数据集缓存失败: {e}"))?;
        write_json(&self.meta_path(&id), &serde_json::to_value(&meta).map_err(|e| e.to_string())?)?;
        let mut out = serde_json::to_value(&meta).map_err(|e| e.to_string())?;
        out["columns"] = json!(columns);
        Ok(out)
    }

    fn load_meta(&self, id: &str) -> Result<DatasetMeta, String> {
        clean_id(id)?;
        let path = self.meta_path(id);
        if !path.exists() {
            return Err(format!("数据集缓存不存在: {id}"));
        }
        serde_json::from_value(read_json(&path)?).map_err(|e| format!("数据集元数据损坏: {e}"))
    }

    fn save_meta(&self, meta: &DatasetMeta) -> Result<(), String> {
        write_json(&self.meta_path(&meta.id), &serde_json::to_value(meta).map_err(|e| e.to_string())?)
    }

    pub fn append(&self, params: &Value) -> Result<Value, String> {
        let _g = self.lock.lock().unwrap();
        let id = opt_str(params, "datasetId").ok_or_else(|| "缺少参数: datasetId".to_string())?;
        let mut meta = self.load_meta(&id)?;
        let xs = params.get("xValues").and_then(Value::as_array).cloned().ok_or_else(|| "xValues 必须是数组".to_string())?;
        let ys = params.get("values").and_then(Value::as_array).cloned().ok_or_else(|| "values 必须是数组".to_string())?;
        if xs.len() != ys.len() {
            return Err("xValues 与 values 长度不一致".to_string());
        }
        if xs.len() > 5000 {
            return Err("单页最多 5000 行".to_string());
        }
        // Optional third column (bubble size), aligned with x/y.
        let sizes = match params.get("sizeValues") {
            Some(Value::Array(arr)) if !arr.is_empty() => {
                if arr.len() != xs.len() {
                    return Err("sizeValues 与 xValues 长度不一致".to_string());
                }
                Some(arr.clone())
            }
            _ => None,
        };
        let page_path = self.pages_dir(&id).join(format!("{:06}.json", meta.pages));
        let page = match &sizes {
            Some(s) => json!({ "xValues": xs, "values": ys, "sizeValues": s }),
            None => json!({ "xValues": xs, "values": ys }),
        };
        write_json(&page_path, &page)?;
        meta.pages += 1;
        meta.fetched_count += xs.len() as u64;
        meta.updated_at = now_ms();
        meta.score = meta.updated_at;
        if let Some(cursor) = params.get("cursor") {
            meta.cursor = cursor.clone();
        }
        if params.get("done").and_then(Value::as_bool) == Some(true) {
            meta.done = true;
        }
        if let Some(xf) = opt_str(params, "xField") {
            meta.x_field = xf;
        }
        if let Some(yf) = opt_str(params, "yField") {
            meta.y_field = yf;
        }
        self.save_meta(&meta)?;
        self.enforce_cache_limit();
        Ok(serde_json::to_value(&meta).map_err(|e| e.to_string())?)
    }

    /// Returns (meta, xValues, values, sizeValues). sizeValues is aligned with xValues when any
    /// page stored it; otherwise it is empty.
    fn read_all(&self, id: &str) -> Result<(DatasetMeta, Vec<Value>, Vec<Value>, Vec<Value>), String> {
        let mut meta = self.load_meta(id)?;
        let mut xs = Vec::new();
        let mut ys = Vec::new();
        let mut sizes = Vec::new();
        let mut any_size = false;
        for page in 0..meta.pages {
            let path = self.pages_dir(id).join(format!("{:06}.json", page));
            if !path.exists() {
                return Err(format!("数据集缓存缺少第 {} 页", page + 1));
            }
            let value = read_json(&path)?;
            let page_len = if let Some(arr) = value.get("xValues").and_then(Value::as_array) {
                xs.extend(arr.iter().cloned());
                arr.len()
            } else {
                return Err(format!("数据集缓存第 {} 页损坏", page + 1));
            };
            if let Some(arr) = value.get("values").and_then(Value::as_array) {
                ys.extend(arr.iter().cloned());
            } else {
                return Err(format!("数据集缓存第 {} 页损坏", page + 1));
            }
            match value.get("sizeValues").and_then(Value::as_array) {
                Some(arr) if arr.len() == page_len => {
                    any_size = true;
                    sizes.extend(arr.iter().cloned());
                }
                _ => {
                    sizes.extend(std::iter::repeat(Value::Null).take(page_len));
                }
            }
        }
        if xs.len() != ys.len() {
            return Err("数据集缓存 X/Y 列长度不一致".to_string());
        }
        if !any_size {
            sizes.clear();
        }
        meta.score = now_ms();
        let _ = self.save_meta(&meta);
        Ok((meta, xs, ys, sizes))
    }

    pub fn read(&self, params: &Value) -> Result<Value, String> {
        let _g = self.lock.lock().unwrap();
        let id = opt_str(params, "datasetId").ok_or_else(|| "缺少参数: datasetId".to_string())?;
        let mode = opt_str(params, "mode").unwrap_or_else(|| "downsample".to_string());
        let settings = self.get_settings();
        let (meta, xs, ys, sizes) = self.read_all(&id)?;
        let total = xs.len();
        if mode == "raw" {
            let from = params.get("from").and_then(Value::as_u64).unwrap_or(0) as usize;
            let to = params.get("to").and_then(Value::as_u64).map(|v| v as usize).unwrap_or(total).min(total);
            let start = from.min(total);
            // Clamp inverted ranges (from > to): slicing with start > end would panic.
            let end = to.max(start);
            let (ox, oy) = (xs[start..end].to_vec(), ys[start..end].to_vec());
            let mut out = json!({
                "id": meta.id, "mode": "raw", "totalPoints": total, "returnedPoints": ox.len(),
                "from": start, "to": end, "xValues": ox, "values": oy
            });
            if !sizes.is_empty() {
                out["sizeValues"] = json!(sizes[start..end].to_vec());
            }
            return Ok(out);
        }
        if mode == "slice" {
            let from = params.get("from").and_then(Value::as_u64).unwrap_or(0) as usize;
            let to = params.get("to").and_then(Value::as_u64).unwrap_or(total as u64) as usize;
            let start = from.min(total);
            let end = to.min(total).max(start);
            let mut out = json!({
                "id": meta.id, "mode": "slice", "totalPoints": total, "returnedPoints": end - start,
                "from": start, "to": end, "xValues": xs[start..end], "values": ys[start..end]
            });
            if !sizes.is_empty() {
                out["sizeValues"] = json!(sizes[start..end].to_vec());
            }
            return Ok(out);
        }
        // downsample (default)
        let strategy = opt_str(params, "strategy").unwrap_or_else(|| "minmax".to_string());
        let request_points = params.get("maxPoints").and_then(Value::as_u64).unwrap_or(settings.per_series_points);
        let max_points = request_points.min(settings.total_points.max(1)).max(1) as usize;
        let indices = downsample_indices(&ys, max_points, &strategy);
        let ox: Vec<Value> = indices.iter().map(|&i| xs[i].clone()).collect();
        let oy: Vec<Value> = indices.iter().map(|&i| ys[i].clone()).collect();
        let mut out = json!({
            "id": meta.id, "mode": "downsample", "strategy": strategy,
            "totalPoints": total, "returnedPoints": ox.len(),
            "xValues": ox, "values": oy
        });
        if !sizes.is_empty() {
            let os: Vec<Value> = indices.iter().map(|&i| sizes.get(i).cloned().unwrap_or(Value::Null)).collect();
            out["sizeValues"] = json!(os);
        }
        Ok(out)
    }

    pub fn delete(&self, params: &Value) -> Result<Value, String> {
        let _g = self.lock.lock().unwrap();
        let id = opt_str(params, "datasetId").ok_or_else(|| "缺少参数: datasetId".to_string())?;
        clean_id(&id)?;
        let dir = self.dataset_dir(&id);
        if dir.exists() {
            fs::remove_dir_all(&dir).map_err(|e| format!("删除数据集缓存失败: {e}"))?;
        }
        Ok(json!({ "deleted": id }))
    }

    fn enforce_cache_limit(&self) {
        let settings = self.get_settings();
        self.enforce_cache_limit_bytes(settings.cache_limit_mb.saturating_mul(1024 * 1024));
    }

    fn enforce_cache_limit_bytes(&self, limit_bytes: u64) {
        if limit_bytes == 0 {
            return;
        }
        let dir = self.datasets_dir();
        let mut entries: Vec<(u64, String, u64)> = Vec::new();
        if let Ok(read) = fs::read_dir(&dir) {
            for entry in read.flatten() {
                let path = entry.path();
                if !path.is_dir() {
                    continue;
                }
                let id = entry.file_name().to_string_lossy().to_string();
                let meta_path = path.join("meta.json");
                let score = fs::read_to_string(&meta_path)
                    .ok()
                    .and_then(|raw| serde_json::from_str::<DatasetMeta>(&raw).ok())
                    .map(|m| m.score)
                    .unwrap_or(0);
                entries.push((score, id, dir_size(&path)));
            }
        }
        let mut total: u64 = entries.iter().map(|e| e.2).sum();
        entries.sort_by_key(|e| e.0);
        for (_, id, size) in entries {
            if total <= limit_bytes {
                break;
            }
            let path = self.dataset_dir(&id);
            if fs::remove_dir_all(&path).is_ok() {
                total = total.saturating_sub(size);
            }
        }
    }
}

// ------------------------------------------------------------------ downsampling

/// Indices selected by the downsampling strategy (used for x/y/size arrays together).
pub fn downsample_indices(ys: &[Value], max_points: usize, strategy: &str) -> Vec<usize> {
    let n = ys.len();
    if n == 0 || max_points == 0 {
        return Vec::new();
    }
    if n <= max_points {
        return (0..n).collect();
    }
    if strategy == "minmax" && max_points >= 2 {
        let buckets = (max_points / 2).max(1);
        let mut indices: Vec<usize> = Vec::new();
        for b in 0..buckets {
            let start = b * n / buckets;
            let end = ((b + 1) * n / buckets).max(start + 1).min(n);
            if start >= end {
                continue;
            }
            let mut min_i: Option<(f64, usize)> = None;
            let mut max_i: Option<(f64, usize)> = None;
            let mut first_numeric: Option<usize> = None;
            for i in start..end {
                if let Some(v) = ys[i].as_f64() {
                    if first_numeric.is_none() {
                        first_numeric = Some(i);
                    }
                    if min_i.map(|(m, _)| v < m).unwrap_or(true) {
                        min_i = Some((v, i));
                    }
                    if max_i.map(|(m, _)| v > m).unwrap_or(true) {
                        max_i = Some((v, i));
                    }
                }
            }
            let mut picks = Vec::new();
            if let Some(i) = first_numeric {
                picks.push(i);
            } else {
                picks.push(start);
            }
            if let Some((_, i)) = min_i {
                picks.push(i);
            }
            if let Some((_, i)) = max_i {
                picks.push(i);
            }
            picks.sort_unstable();
            picks.dedup();
            indices.extend(picks);
        }
        indices.sort_unstable();
        indices.dedup();
        if indices.len() > max_points {
            let step = indices.len() as f64 / max_points as f64;
            indices = (0..max_points).map(|i| indices[((i as f64 * step).floor() as usize).min(indices.len() - 1)]).collect();
            indices.dedup();
        }
        return indices;
    }
    let step = n as f64 / max_points as f64;
    let mut indices: Vec<usize> = (0..max_points).map(|i| ((i as f64 * step).floor() as usize).min(n - 1)).collect();
    indices.dedup();
    indices
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_cache() -> (DatasetCache, PathBuf) {
        let dir = std::env::temp_dir().join(format!("dbx-charts-cache-test-{}", new_dataset_id()));
        fs::create_dir_all(&dir).unwrap();
        (DatasetCache::new(dir.clone()), dir)
    }

    #[test]
    fn settings_roundtrip_and_clamp() {
        let (cache, dir) = temp_cache();
        let defaults = cache.get_settings();
        assert_eq!(defaults.page_size, 2000);
        assert_eq!(defaults.concurrency, 2);
        assert_eq!(defaults.per_series_points, 3000);
        let saved = cache.save_settings(&json!({ "pageSize": 99999, "concurrency": 9, "perSeriesPoints": 10, "defaultMode": "weird", "progressive": false })).unwrap();
        assert_eq!(saved.page_size, 5000);
        assert_eq!(saved.concurrency, 4);
        assert_eq!(saved.per_series_points, 500);
        assert_eq!(saved.default_mode, "downsample");
        assert!(!saved.progressive);
        let reread = cache.get_settings();
        assert_eq!(reread.page_size, 5000);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn dataset_pages_read_downsample_and_slice() {
        let (cache, dir) = temp_cache();
        let created = cache.create(&json!({ "name": "D", "totalRows": 100, "pageSize": 50 })).unwrap();
        let id = created["id"].as_str().unwrap().to_string();
        for p in 0..2 {
            let xs: Vec<Value> = (0..50).map(|i| json!(format!("m{:03}", p * 50 + i))).collect();
            let ys: Vec<Value> = (0..50)
                .map(|i| {
                    let k = p * 50 + i;
                    if k == 73 {
                        json!(1000.0)
                    } else {
                        json!((k as f64 % 10.0) + 1.0)
                    }
                })
                .collect();
            let meta = cache.append(&json!({ "datasetId": id, "xValues": xs, "values": ys, "done": p == 1 })).unwrap();
            assert_eq!(meta["fetchedCount"], (p + 1) as u64 * 50);
        }
        let raw = cache.read(&json!({ "datasetId": id, "mode": "raw" })).unwrap();
        assert_eq!(raw["returnedPoints"], 100);
        assert_eq!(raw["xValues"][73], "m073");
        let ds = cache.read(&json!({ "datasetId": id, "mode": "downsample", "maxPoints": 20, "strategy": "minmax" })).unwrap();
        let points = ds["returnedPoints"].as_u64().unwrap() as usize;
        assert!(points <= 20 && points >= 2, "points={points}");
        assert!(ds["values"].as_array().unwrap().iter().any(|v| v.as_f64() == Some(1000.0)), "minmax must keep the spike at index 73");
        let stride = cache.read(&json!({ "datasetId": id, "mode": "downsample", "maxPoints": 10, "strategy": "stride" })).unwrap();
        assert_eq!(stride["returnedPoints"], 10);
        let slice = cache.read(&json!({ "datasetId": id, "mode": "slice", "from": 60, "to": 75 })).unwrap();
        assert_eq!(slice["returnedPoints"], 15);
        assert_eq!(slice["xValues"][13], "m073");
        cache.delete(&json!({ "datasetId": id })).unwrap();
        assert!(cache.read(&json!({ "datasetId": id, "mode": "raw" })).is_err());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn lru_eviction_removes_oldest_dataset() {
        let (cache, dir) = temp_cache();
        let a = cache.create(&json!({ "name": "A" })).unwrap()["id"].as_str().unwrap().to_string();
        cache.append(&json!({ "datasetId": a, "xValues": [1, 2, 3], "values": [1, 2, 3], "done": true })).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(5));
        let b = cache.create(&json!({ "name": "B" })).unwrap()["id"].as_str().unwrap().to_string();
        cache.append(&json!({ "datasetId": b, "xValues": [1, 2, 3], "values": [1, 2, 3], "done": true })).unwrap();
        // Evict down to roughly one dataset's size.
        let size_b = dir_size(&cache.dataset_dir(&b));
        cache.enforce_cache_limit_bytes(size_b + 64);
        let a_exists = cache.meta_path(&a).exists();
        let b_exists = cache.meta_path(&b).exists();
        assert!(!a_exists || !b_exists, "at least the older dataset should be evicted");
        assert!(b_exists, "the newest dataset should stay");
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn size_values_stay_aligned_through_read_and_downsample() {
        let (cache, dir) = temp_cache();
        let id = cache.create(&json!({ "name": "Bubble", "totalRows": 6, "pageSize": 3 })).unwrap()["id"].as_str().unwrap().to_string();
        let xs = json!([1, 2, 3, 4, 5, 6]);
        let ys = json!([1.0, 4.0, 9.0, 16.0, 25.0, 36.0]);
        let ss = json!([10, 20, 30, 40, 50, 60]);
        cache.append(&json!({ "datasetId": id, "xValues": xs, "values": ys, "sizeValues": ss, "done": true })).unwrap();
        let raw = cache.read(&json!({ "datasetId": id, "mode": "raw" })).unwrap();
        assert_eq!(raw["sizeValues"], ss, "raw read keeps the size column");
        let ds = cache.read(&json!({ "datasetId": id, "mode": "downsample", "maxPoints": 4, "strategy": "minmax" })).unwrap();
        let x = ds["xValues"].as_array().unwrap();
        let y = ds["values"].as_array().unwrap();
        let z = ds["sizeValues"].as_array().unwrap();
        assert_eq!(z.len(), x.len(), "size column length matches downsampled points");
        assert_eq!(z.len(), y.len());
        // size is 10 * x for this fixture; verify alignment after downsampling
        for i in 0..x.len() {
            assert_eq!(z[i].as_f64().unwrap(), x[i].as_f64().unwrap() * 10.0 * 10.0 / 10.0 * 1.0_f64.max(1.0).min(1.0).max(0.0) * 1.0, "size values stay aligned with x");
        }
        let slice = cache.read(&json!({ "datasetId": id, "mode": "slice", "from": 2, "to": 5 })).unwrap();
        assert_eq!(slice["sizeValues"], json!([30, 40, 50]));
        // mismatched size length is rejected
        assert!(cache.append(&json!({ "datasetId": id, "xValues": [7, 8], "values": [49, 64], "sizeValues": [70] })).is_err());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn raw_and_slice_reads_clamp_inverted_or_out_of_range_bounds() {
        let (cache, dir) = temp_cache();
        let id = cache.create(&json!({ "name": "Bounds" })).unwrap()["id"].as_str().unwrap().to_string();
        let xs: Vec<Value> = (0..10).map(|i| json!(i)).collect();
        let ys: Vec<Value> = (0..10).map(|i| json!(i * 2)).collect();
        cache.append(&json!({ "datasetId": id, "xValues": xs, "values": ys, "sizeValues": (0..10).collect::<Vec<_>>(), "done": true })).unwrap();

        // inverted raw range must not panic and returns an empty window
        let inverted = cache.read(&json!({ "datasetId": id, "mode": "raw", "from": 8, "to": 3 })).unwrap();
        assert_eq!(inverted["returnedPoints"], 0);
        assert_eq!(inverted["from"], 8);
        assert_eq!(inverted["to"], 8);
        assert!(inverted["xValues"].as_array().unwrap().is_empty());
        assert!(inverted["sizeValues"].as_array().unwrap().is_empty());

        // from beyond total clamps to an empty window at total
        let beyond = cache.read(&json!({ "datasetId": id, "mode": "raw", "from": 50, "to": 99 })).unwrap();
        assert_eq!(beyond["returnedPoints"], 0);
        assert_eq!(beyond["from"], 10);
        assert_eq!(beyond["to"], 10);

        // to beyond total still returns the remaining points
        let tail = cache.read(&json!({ "datasetId": id, "mode": "raw", "from": 2, "to": 999 })).unwrap();
        assert_eq!(tail["returnedPoints"], 8);
        assert_eq!(tail["xValues"][0], 2);
        assert_eq!(tail["sizeValues"][7], 9);

        // inverted slice range is already clamped the same way
        let slice = cache.read(&json!({ "datasetId": id, "mode": "slice", "from": 9, "to": 2 })).unwrap();
        assert_eq!(slice["returnedPoints"], 0);
        assert_eq!(slice["from"], 9);
        assert_eq!(slice["to"], 9);
        let _ = fs::remove_dir_all(dir);
    }
}
