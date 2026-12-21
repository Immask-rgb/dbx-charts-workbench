//! Local storage for chart projects.
//!
//! Layout under `DBX_PLUGIN_DATA_DIR`:
//! ```text
//! projects/
//! ├── index.json
//! └── <projectId>/
//!     ├── project.json
//!     └── charts/<chartId>.json
//! ```
//! Folder depth counts directory levels below the project root; the project root
//! itself is level 0 and folders may be nested at most [`MAX_FOLDER_DEPTH`] deep.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

pub const MAX_FOLDER_DEPTH: usize = 3;
pub const MAX_NAME_CHARS: usize = 80;
pub const MAX_CHART_BYTES: usize = 6 * 1024 * 1024;
pub const DEFAULT_KIND: &str = "line";
pub const CHART_KINDS: &[&str] = &["line", "scatter", "bar", "hbar", "area", "pie", "combo", "bubble", "boxplot", "histogram", "radar", "heatmap", "kline", "pareto", "waterfall"];

static ID_COUNTER: AtomicU64 = AtomicU64::new(0);

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn new_id(prefix: &str) -> String {
    let n = ID_COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}{:x}{:x}", now_ms(), n)
}

/// Recursively copy a directory tree (used when duplicating a chart's dataset cache).
fn copy_dir_all(src: &std::path::Path, dst: &std::path::Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let target = dst.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir_all(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

fn default_schema() -> u32 {
    1
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProjectMeta {
    pub id: String,
    pub name: String,
    pub created_at: u64,
    pub updated_at: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FolderNode {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub parent_id: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ChartNode {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub parent_id: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    #[serde(default = "default_schema")]
    pub schema_version: u32,
    pub id: String,
    pub name: String,
    pub created_at: u64,
    pub updated_at: u64,
    #[serde(default)]
    pub folders: Vec<FolderNode>,
    #[serde(default)]
    pub charts: Vec<ChartNode>,
}

#[derive(Serialize, Deserialize, Default, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct ProjectIndex {
    #[serde(default)]
    projects: Vec<ProjectMeta>,
}

pub struct Store {
    root: PathBuf,
    lock: Mutex<()>,
}

fn clean_name(name: &str, what: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(format!("{what}名称不能为空"));
    }
    if trimmed.chars().count() > MAX_NAME_CHARS {
        return Err(format!("{what}名称不能超过 {MAX_NAME_CHARS} 个字符"));
    }
    if trimmed.chars().any(|c| c.is_control()) {
        return Err(format!("{what}名称包含非法字符"));
    }
    Ok(trimmed.to_string())
}

fn safe_id(id: &str, what: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 80
        || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err(format!("非法的{what}标识: {id}"));
    }
    Ok(())
}

fn write_json(path: &PathBuf, value: &Value) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }
    let bytes = serde_json::to_vec_pretty(value).map_err(|e| format!("序列化失败: {e}"))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, &bytes).map_err(|e| format!("写入失败: {e}"))?;
    fs::rename(&tmp, path).map_err(|e| format!("保存失败: {e}"))?;
    Ok(())
}

fn read_json(path: &PathBuf) -> Result<Value, String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("读取失败: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("解析失败: {e}"))
}

/// Give every cached dataset referenced by a copied chart its own cache directory.
/// Copies must never share a `cacheId` with the source chart: refreshing or deleting one
/// chart removes its old cache (the UI calls `datasets/delete`), which would otherwise break
/// the other chart's raw/downsample data.
fn duplicate_dataset_caches(root: &std::path::Path, doc: &mut Value, now: u64) {
    if let Some(datasets) = doc.get_mut("datasets").and_then(Value::as_array_mut) {
        for ds in datasets {
            let old_cache = ds.get("cacheId").and_then(Value::as_str).map(str::to_string);
            if let Some(old_cache) = old_cache {
                let src = root.join("datasets").join(&old_cache);
                if src.is_dir() {
                    let new_cache = new_id("ds");
                    let dst = root.join("datasets").join(&new_cache);
                    if copy_dir_all(&src, &dst).is_ok() {
                        if let Some(obj) = ds.as_object_mut() {
                            obj.insert("cacheId".into(), json!(new_cache));
                        }
                        // Stamp the copied cache with its new identity so LRU sees it as recent.
                        let meta_path = dst.join("meta.json");
                        if let Ok(raw) = fs::read_to_string(&meta_path) {
                            if let Ok(mut meta) = serde_json::from_str::<Value>(&raw) {
                                if let Some(m) = meta.as_object_mut() {
                                    m.insert("id".into(), json!(new_cache));
                                    m.insert("score".into(), json!(now));
                                    m.insert("updatedAt".into(), json!(now));
                                }
                                if let Ok(bytes) = serde_json::to_vec(&meta) {
                                    let _ = fs::write(&meta_path, bytes);
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

fn valid_cache_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 80 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

/// Dataset cache ids referenced by a chart document (invalid/unsafe ids are ignored).
fn doc_cache_ids(doc: &Value) -> Vec<String> {
    doc.get("datasets")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|ds| ds.get("cacheId").and_then(Value::as_str))
                .filter(|id| valid_cache_id(id))
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default()
}

/// Natural chart document written when a chart file is created without an initial document.
pub fn default_chart_doc(id: &str, name: &str, kind: &str) -> Value {
    let kind = if CHART_KINDS.contains(&kind) { kind } else { DEFAULT_KIND };
    let now = now_ms();
    json!({
        "schemaVersion": 1,
        "id": id,
        "name": name,
        "kind": kind,
        "title": name,
        "legend": true,
        "anim": true,
        "palette": 0,
        "dual": false,
        "yLog": false,
        "grid": true,
        "xName": "X",
        "yName": "Y",
        "datasets": [],
        "revision": 0,
        "createdAt": now,
        "updatedAt": now
    })
}

impl Store {
    pub fn new(root: PathBuf) -> Self {
        Self { root, lock: Mutex::new(()) }
    }

    pub fn from_env() -> Self {
        let root = std::env::var_os("DBX_PLUGIN_DATA_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")).join(".dbx-charts-data"));
        Self::new(root)
    }

    pub fn root(&self) -> PathBuf {
        self.root.clone()
    }

    fn projects_dir(&self) -> PathBuf {
        self.root.join("projects")
    }
    fn project_dir(&self, project_id: &str) -> PathBuf {
        self.projects_dir().join(project_id)
    }
    fn project_file(&self, project_id: &str) -> PathBuf {
        self.project_dir(project_id).join("project.json")
    }
    fn charts_dir(&self, project_id: &str) -> PathBuf {
        self.project_dir(project_id).join("charts")
    }
    fn chart_file(&self, project_id: &str, chart_id: &str) -> PathBuf {
        self.charts_dir(project_id).join(format!("{chart_id}.json"))
    }
    fn index_file(&self) -> PathBuf {
        self.projects_dir().join("index.json")
    }

    fn read_index(&self) -> Result<ProjectIndex, String> {
        let path = self.index_file();
        if !path.exists() {
            return Ok(ProjectIndex::default());
        }
        Ok(serde_json::from_value(read_json(&path)?).map_err(|e| format!("项目索引损坏: {e}"))?)
    }

    fn write_index(&self, index: &ProjectIndex) -> Result<(), String> {
        write_json(&self.index_file(), &serde_json::to_value(index).map_err(|e| e.to_string())?)
    }

    fn load_project(&self, project_id: &str) -> Result<Project, String> {
        safe_id(project_id, "项目")?;
        let path = self.project_file(project_id);
        if !path.exists() {
            return Err(format!("项目不存在: {project_id}"));
        }
        serde_json::from_value(read_json(&path)?).map_err(|e| format!("项目文件损坏: {e}"))
    }

    /// Persist the project file and refresh its entry in the project index.
    fn persist_project(&self, project: &mut Project) -> Result<(), String> {
        project.updated_at = now_ms();
        write_json(&self.project_file(&project.id), &serde_json::to_value(&*project).map_err(|e| e.to_string())?)?;
        let mut index = self.read_index()?;
        let meta = ProjectMeta {
            id: project.id.clone(),
            name: project.name.clone(),
            created_at: project.created_at,
            updated_at: project.updated_at,
        };
        match index.projects.iter_mut().find(|p| p.id == project.id) {
            Some(existing) => *existing = meta,
            None => index.projects.push(meta),
        }
        self.write_index(&index)
    }

    fn folder_index(project: &Project, folder_id: &str) -> Result<usize, String> {
        project
            .folders
            .iter()
            .position(|f| f.id == folder_id)
            .ok_or_else(|| format!("目录不存在: {folder_id}"))
    }

    fn check_parent(project: &Project, parent_id: Option<&str>) -> Result<(), String> {
        if let Some(pid) = parent_id {
            Self::folder_index(project, pid)?;
        }
        Ok(())
    }

    fn folder_depth(project: &Project, folder_id: &str) -> Result<usize, String> {
        let mut depth = 0usize;
        let mut cur = Some(folder_id.to_string());
        let mut guard = 0usize;
        while let Some(id) = cur {
            guard += 1;
            if guard > 128 {
                return Err("目录层级异常（存在循环引用）".to_string());
            }
            depth += 1;
            let idx = Self::folder_index(project, &id)?;
            cur = project.folders[idx].parent_id.clone();
        }
        Ok(depth)
    }

    fn parent_depth(project: &Project, parent_id: Option<&str>) -> Result<usize, String> {
        match parent_id {
            Some(pid) => Self::folder_depth(project, pid),
            None => Ok(0),
        }
    }

    fn subtree_height(project: &Project, folder_id: &str) -> usize {
        let mut height = 1usize;
        for child in project.folders.iter().filter(|f| f.parent_id.as_deref() == Some(folder_id)) {
            height = height.max(1 + Self::subtree_height(project, &child.id));
        }
        height
    }

    fn collect_descendant_folders(project: &Project, folder_id: &str) -> HashSet<String> {
        let mut set = HashSet::new();
        let mut stack = vec![folder_id.to_string()];
        while let Some(id) = stack.pop() {
            if !set.insert(id.clone()) {
                continue;
            }
            for child in project.folders.iter().filter(|f| f.parent_id.as_deref() == Some(id.as_str())) {
                stack.push(child.id.clone());
            }
        }
        set
    }

    fn chart_node(project: &Project, chart_id: &str) -> Result<ChartNode, String> {
        project
            .charts
            .iter()
            .find(|c| c.id == chart_id)
            .cloned()
            .ok_or_else(|| format!("图表不存在: {chart_id}"))
    }

    fn read_chart_raw(&self, project: &Project, chart_id: &str) -> Result<Value, String> {
        safe_id(chart_id, "图表")?;
        let node = Self::chart_node(project, chart_id)?;
        let path = self.chart_file(&project.id, chart_id);
        if !path.exists() {
            return Err(format!("图表文件不存在: {chart_id}"));
        }
        let mut doc = read_json(&path)?;
        if let Some(obj) = doc.as_object_mut() {
            obj.insert("id".into(), json!(node.id));
            obj.insert("name".into(), json!(node.name));
        }
        Ok(doc)
    }

    // ------------------------------------------------------------------ RPC

    /// Delete dataset caches that are no longer referenced by any chart after a delete operation.
    /// Caches still referenced by another chart (e.g. legacy copies sharing a cacheId) are kept.
    fn remove_unreferenced_caches(&self, candidates: &[String]) {
        let mut pending: HashSet<String> = candidates.iter().filter(|id| valid_cache_id(id)).cloned().collect();
        if pending.is_empty() {
            return;
        }
        if let Ok(index) = self.read_index() {
            for meta in &index.projects {
                if pending.is_empty() {
                    break;
                }
                if let Ok(project) = self.load_project(&meta.id) {
                    for chart in &project.charts {
                        if pending.is_empty() {
                            break;
                        }
                        if let Ok(doc) = self.read_chart_raw(&project, &chart.id) {
                            for id in doc_cache_ids(&doc) {
                                pending.remove(&id);
                            }
                        }
                    }
                }
            }
        }
        for id in pending {
            let dir = self.root.join("datasets").join(&id);
            if dir.is_dir() {
                let _ = fs::remove_dir_all(&dir);
            }
        }
    }

    pub fn list_projects(&self) -> Result<Value, String> {
        let _g = self.lock.lock().unwrap();
        let index = self.read_index()?;
        let mut projects = Vec::new();
        for meta in index.projects {
            let (folders, charts) = match self.load_project(&meta.id) {
                Ok(p) => (p.folders.len(), p.charts.len()),
                Err(_) => (0, 0),
            };
            projects.push(json!({
                "id": meta.id, "name": meta.name,
                "createdAt": meta.created_at, "updatedAt": meta.updated_at,
                "folderCount": folders, "chartCount": charts
            }));
        }
        Ok(json!({ "projects": projects }))
    }

    pub fn create_project(&self, name: &str) -> Result<Value, String> {
        let name = clean_name(name, "项目")?;
        let _g = self.lock.lock().unwrap();
        let index = self.read_index()?;
        if index.projects.iter().any(|p| p.name.eq_ignore_ascii_case(&name)) {
            return Err(format!("已存在同名项目: {name}"));
        }
        let now = now_ms();
        let project = Project {
            schema_version: 1,
            id: new_id("p"),
            name,
            created_at: now,
            updated_at: now,
            folders: Vec::new(),
            charts: Vec::new(),
        };
        fs::create_dir_all(self.charts_dir(&project.id)).map_err(|e| format!("创建项目目录失败: {e}"))?;
        let mut project = project;
        self.persist_project(&mut project)?;
        Ok(serde_json::to_value(project).map_err(|e| e.to_string())?)
    }

    pub fn rename_project(&self, project_id: &str, name: &str) -> Result<Value, String> {
        let name = clean_name(name, "项目")?;
        let _g = self.lock.lock().unwrap();
        let mut project = self.load_project(project_id)?;
        project.name = name;
        self.persist_project(&mut project)?;
        Ok(serde_json::to_value(project).map_err(|e| e.to_string())?)
    }

    pub fn delete_project(&self, project_id: &str) -> Result<Value, String> {
        let _g = self.lock.lock().unwrap();
        safe_id(project_id, "项目")?;
        let mut index = self.read_index()?;
        let before = index.projects.len();
        index.projects.retain(|p| p.id != project_id);
        if index.projects.len() == before {
            return Err(format!("项目不存在: {project_id}"));
        }
        // Collect dataset caches referenced by the project's charts before removing them.
        let mut cache_ids = Vec::new();
        if let Ok(project) = self.load_project(project_id) {
            for chart in &project.charts {
                if let Ok(doc) = self.read_chart_raw(&project, &chart.id) {
                    cache_ids.extend(doc_cache_ids(&doc));
                }
            }
        }
        self.write_index(&index)?;
        let dir = self.project_dir(project_id);
        if dir.exists() {
            fs::remove_dir_all(&dir).map_err(|e| format!("删除项目目录失败: {e}"))?;
        }
        self.remove_unreferenced_caches(&cache_ids);
        Ok(json!({ "deleted": project_id }))
    }

    pub fn get_project(&self, project_id: &str) -> Result<Value, String> {
        let _g = self.lock.lock().unwrap();
        let project = self.load_project(project_id)?;
        Ok(serde_json::to_value(project).map_err(|e| e.to_string())?)
    }

    pub fn create_folder(&self, project_id: &str, parent_id: Option<&str>, name: &str) -> Result<Value, String> {
        let name = clean_name(name, "目录")?;
        let _g = self.lock.lock().unwrap();
        let mut project = self.load_project(project_id)?;
        Self::check_parent(&project, parent_id)?;
        let parent_depth = Self::parent_depth(&project, parent_id)?;
        if parent_depth + 1 > MAX_FOLDER_DEPTH {
            return Err(format!("目录层级已达上限（最高 {MAX_FOLDER_DEPTH} 层），不能在此新建子目录"));
        }
        let node = FolderNode { id: new_id("f"), name, parent_id: parent_id.map(|s| s.to_string()) };
        project.folders.push(node.clone());
        self.persist_project(&mut project)?;
        Ok(serde_json::to_value(node).map_err(|e| e.to_string())?)
    }

    pub fn rename_folder(&self, project_id: &str, folder_id: &str, name: &str) -> Result<Value, String> {
        let name = clean_name(name, "目录")?;
        let _g = self.lock.lock().unwrap();
        let mut project = self.load_project(project_id)?;
        let idx = Self::folder_index(&project, folder_id)?;
        project.folders[idx].name = name;
        let node = project.folders[idx].clone();
        self.persist_project(&mut project)?;
        Ok(serde_json::to_value(node).map_err(|e| e.to_string())?)
    }

    pub fn delete_folder(&self, project_id: &str, folder_id: &str) -> Result<Value, String> {
        let _g = self.lock.lock().unwrap();
        let mut project = self.load_project(project_id)?;
        Self::folder_index(&project, folder_id)?;
        let doomed = Self::collect_descendant_folders(&project, folder_id);
        let removed_charts: Vec<String> = project
            .charts
            .iter()
            .filter(|c| c.parent_id.as_deref().map(|p| doomed.contains(p)).unwrap_or(false))
            .map(|c| c.id.clone())
            .collect();
        let mut cache_ids = Vec::new();
        for chart_id in &removed_charts {
            if let Ok(doc) = self.read_chart_raw(&project, chart_id) {
                cache_ids.extend(doc_cache_ids(&doc));
            }
            let path = self.chart_file(project_id, chart_id);
            if path.exists() {
                let _ = fs::remove_file(path);
            }
        }
        project.charts.retain(|c| !removed_charts.contains(&c.id));
        project.folders.retain(|f| !doomed.contains(&f.id));
        self.persist_project(&mut project)?;
        self.remove_unreferenced_caches(&cache_ids);
        Ok(json!({ "deleted": folder_id, "removedFolders": doomed.len(), "removedCharts": removed_charts.len() }))
    }

    /// Create a chart file in a folder (or at the project root when `parent_id` is `None`).
    /// `doc` may be a full chart document; on creation the frontend usually passes the initial document.
    pub fn create_chart(&self, project_id: &str, parent_id: Option<&str>, name: &str, kind: Option<&str>, doc: Option<Value>) -> Result<Value, String> {
        let name = clean_name(name, "图表")?;
        let _g = self.lock.lock().unwrap();
        let mut project = self.load_project(project_id)?;
        Self::check_parent(&project, parent_id)?;
        let kind = kind.filter(|k| CHART_KINDS.contains(k)).unwrap_or(DEFAULT_KIND);
        let chart_id = new_id("c");
        let mut document = match doc {
            Some(Value::Object(map)) => Value::Object(map),
            Some(_) => return Err("图表文档必须是对象".to_string()),
            None => default_chart_doc(&chart_id, &name, kind),
        };
        let now = now_ms();
        let bytes = serde_json::to_vec(&document).map_err(|e| e.to_string())?;
        if bytes.len() > MAX_CHART_BYTES {
            return Err("图表文档过大（上限 6 MiB）".to_string());
        }
        {
            let obj = document.as_object_mut().ok_or("图表文档必须是对象")?;
            obj.insert("schemaVersion".into(), json!(1));
            obj.insert("id".into(), json!(chart_id));
            obj.insert("name".into(), json!(name));
            obj.insert("revision".into(), json!(0));
            obj.insert("createdAt".into(), json!(now));
            obj.insert("updatedAt".into(), json!(now));
        }
        write_json(&self.chart_file(project_id, &chart_id), &document)?;
        let node = ChartNode { id: chart_id.clone(), name, parent_id: parent_id.map(|s| s.to_string()) };
        project.charts.push(node.clone());
        self.persist_project(&mut project)?;
        let mut out = serde_json::to_value(node).map_err(|e| e.to_string())?;
        out["chart"] = document;
        Ok(out)
    }

    pub fn read_chart(&self, project_id: &str, chart_id: &str) -> Result<Value, String> {
        let _g = self.lock.lock().unwrap();
        let project = self.load_project(project_id)?;
        self.read_chart_raw(&project, chart_id)
    }

    pub fn save_chart(&self, project_id: &str, mut chart: Value) -> Result<Value, String> {
        let _g = self.lock.lock().unwrap();
        let mut project = self.load_project(project_id)?;
        let chart_id = chart.get("id").and_then(Value::as_str).unwrap_or_default().to_string();
        safe_id(&chart_id, "图表")?;
        let node = Self::chart_node(&project, &chart_id)?;
        let bytes = serde_json::to_vec(&chart).map_err(|e| e.to_string())?;
        if bytes.len() > MAX_CHART_BYTES {
            return Err("图表文档过大（上限 6 MiB）".to_string());
        }
        let previous_revision = self
            .chart_file(project_id, &chart_id)
            .exists()
            .then(|| read_json(&self.chart_file(project_id, &chart_id)).ok())
            .flatten()
            .and_then(|v| v.get("revision").and_then(Value::as_u64))
            .unwrap_or(0);
        let obj = chart.as_object_mut().ok_or("图表文档必须是对象")?;
        obj.insert("schemaVersion".into(), json!(1));
        obj.insert("id".into(), json!(chart_id));
        obj.insert("name".into(), json!(node.name));
        obj.insert("revision".into(), json!(previous_revision + 1));
        obj.insert("updatedAt".into(), json!(now_ms()));
        if !obj.contains_key("createdAt") {
            obj.insert("createdAt".into(), json!(now_ms()));
        }
        write_json(&self.chart_file(project_id, &chart_id), &chart)?;
        self.persist_project(&mut project)?;
        Ok(chart)
    }

    pub fn rename_chart(&self, project_id: &str, chart_id: &str, name: &str) -> Result<Value, String> {
        let name = clean_name(name, "图表")?;
        let _g = self.lock.lock().unwrap();
        let mut project = self.load_project(project_id)?;
        let idx = project
            .charts
            .iter()
            .position(|c| c.id == chart_id)
            .ok_or_else(|| format!("图表不存在: {chart_id}"))?;
        project.charts[idx].name = name.clone();
        let node = project.charts[idx].clone();
        // keep the chart document in sync
        let path = self.chart_file(project_id, chart_id);
        if path.exists() {
            if let Ok(mut doc) = read_json(&path) {
                if let Some(obj) = doc.as_object_mut() {
                    obj.insert("name".into(), json!(name));
                    let _ = write_json(&path, &doc);
                }
            }
        }
        self.persist_project(&mut project)?;
        Ok(serde_json::to_value(node).map_err(|e| e.to_string())?)
    }

    pub fn delete_chart(&self, project_id: &str, chart_id: &str) -> Result<Value, String> {
        let _g = self.lock.lock().unwrap();
        let mut project = self.load_project(project_id)?;
        let before = project.charts.len();
        let cache_ids = self.read_chart_raw(&project, chart_id).map(|doc| doc_cache_ids(&doc)).unwrap_or_default();
        project.charts.retain(|c| c.id != chart_id);
        if project.charts.len() == before {
            return Err(format!("图表不存在: {chart_id}"));
        }
        let path = self.chart_file(project_id, chart_id);
        if path.exists() {
            fs::remove_file(&path).map_err(|e| format!("删除图表文件失败: {e}"))?;
        }
        self.persist_project(&mut project)?;
        self.remove_unreferenced_caches(&cache_ids);
        Ok(json!({ "deleted": chart_id }))
    }

    // ------------------------------------------------------------- copy / move

    fn clone_folder_recursive(self_ctx: &Store, project_id: &str, project: &mut Project, source_id: &str, new_parent: Option<String>, top_level: bool) -> Result<String, String> {
        let source = project
            .folders
            .iter()
            .find(|f| f.id == source_id)
            .cloned()
            .ok_or_else(|| format!("目录不存在: {source_id}"))?;
        let new_folder_id = new_id("f");
        let name = if top_level { format!("{} 副本", source.name) } else { source.name.clone() };
        project.folders.push(FolderNode { id: new_folder_id.clone(), name, parent_id: new_parent });
        let direct_charts: Vec<ChartNode> = project
            .charts
            .iter()
            .filter(|c| c.parent_id.as_deref() == Some(source_id))
            .cloned()
            .collect();
        for chart in direct_charts {
            let mut doc = self_ctx.read_chart_raw(project, &chart.id)?;
            let new_chart_id = new_id("c");
            let now = now_ms();
            if let Some(obj) = doc.as_object_mut() {
                obj.insert("id".into(), json!(new_chart_id));
                obj.insert("createdAt".into(), json!(now));
                obj.insert("updatedAt".into(), json!(now));
                obj.insert("revision".into(), json!(0));
            }
            duplicate_dataset_caches(&self_ctx.root, &mut doc, now);
            write_json(&self_ctx.chart_file(project_id, &new_chart_id), &doc)?;
            project.charts.push(ChartNode { id: new_chart_id, name: chart.name, parent_id: Some(new_folder_id.clone()) });
        }
        let child_ids: Vec<String> = project
            .folders
            .iter()
            .filter(|f| f.parent_id.as_deref() == Some(source_id))
            .map(|f| f.id.clone())
            .collect();
        for child_id in child_ids {
            Self::clone_folder_recursive(self_ctx, project_id, project, &child_id, Some(new_folder_id.clone()), false)?;
        }
        Ok(new_folder_id)
    }

    pub fn copy_node(&self, project_id: &str, kind: &str, id: &str, target_parent: Option<&str>) -> Result<Value, String> {
        let _g = self.lock.lock().unwrap();
        let mut project = self.load_project(project_id)?;
        Self::check_parent(&project, target_parent)?;
        match kind {
            "chart" => {
                let source = Self::chart_node(&project, id)?;
                let mut doc = self.read_chart_raw(&project, id)?;
                let new_chart_id = new_id("c");
                let now = now_ms();
                if let Some(obj) = doc.as_object_mut() {
                    obj.insert("id".into(), json!(new_chart_id));
                    obj.insert("name".into(), json!(format!("{} 副本", source.name)));
                    obj.insert("createdAt".into(), json!(now));
                    obj.insert("updatedAt".into(), json!(now));
                    obj.insert("revision".into(), json!(0));
                }
                // Cached large datasets: give the copy its own cache directory so refreshing or
                // deleting one chart never breaks the other's raw/downsample data.
                duplicate_dataset_caches(&self.root, &mut doc, now);
                write_json(&self.chart_file(project_id, &new_chart_id), &doc)?;
                let node = ChartNode { id: new_chart_id, name: format!("{} 副本", source.name), parent_id: target_parent.map(|s| s.to_string()) };
                project.charts.push(node.clone());
                self.persist_project(&mut project)?;
                Ok(json!({ "kind": "chart", "node": node }))
            }
            "folder" => {
                let source = project
                    .folders
                    .iter()
                    .find(|f| f.id == id)
                    .cloned()
                    .ok_or_else(|| format!("目录不存在: {id}"))?;
                let target_depth = Self::parent_depth(&project, target_parent)?;
                let height = Self::subtree_height(&project, &source.id);
                if target_depth + height > MAX_FOLDER_DEPTH {
                    return Err(format!("复制后会超过目录层级上限（最高 {MAX_FOLDER_DEPTH} 层）"));
                }
                let new_id = Self::clone_folder_recursive(self, project_id, &mut project, &source.id, target_parent.map(|s| s.to_string()), true)?;
                self.persist_project(&mut project)?;
                let node = project.folders.iter().find(|f| f.id == new_id).cloned().unwrap_or(source);
                Ok(json!({ "kind": "folder", "node": node }))
            }
            other => Err(format!("不支持复制节点类型: {other}")),
        }
    }

    pub fn move_node(&self, project_id: &str, kind: &str, id: &str, target_parent: Option<&str>) -> Result<Value, String> {
        let _g = self.lock.lock().unwrap();
        let mut project = self.load_project(project_id)?;
        Self::check_parent(&project, target_parent)?;
        match kind {
            "chart" => {
                let idx = project
                    .charts
                    .iter()
                    .position(|c| c.id == id)
                    .ok_or_else(|| format!("图表不存在: {id}"))?;
                project.charts[idx].parent_id = target_parent.map(|s| s.to_string());
                let node = project.charts[idx].clone();
                self.persist_project(&mut project)?;
                Ok(json!({ "kind": "chart", "node": node }))
            }
            "folder" => {
                let idx = Self::folder_index(&project, id)?;
                if target_parent == Some(id) {
                    return Err("不能把目录移动到它自己里面".to_string());
                }
                if let Some(tp) = target_parent {
                    // target must not be a descendant of the moved folder
                    let desc = Self::collect_descendant_folders(&project, id);
                    if desc.contains(tp) {
                        return Err("不能把目录移动到它的子目录里".to_string());
                    }
                }
                let target_depth = Self::parent_depth(&project, target_parent)?;
                let height = Self::subtree_height(&project, id);
                if target_depth + height > MAX_FOLDER_DEPTH {
                    return Err(format!("移动后会超过目录层级上限（最高 {MAX_FOLDER_DEPTH} 层）"));
                }
                project.folders[idx].parent_id = target_parent.map(|s| s.to_string());
                let node = project.folders[idx].clone();
                self.persist_project(&mut project)?;
                Ok(json!({ "kind": "folder", "node": node }))
            }
            other => Err(format!("不支持移动节点类型: {other}")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_store() -> (Store, PathBuf) {
        let dir = std::env::temp_dir().join(format!("dbx-charts-test-{}-{}", now_ms(), ID_COUNTER.fetch_add(1, Ordering::Relaxed)));
        fs::create_dir_all(&dir).unwrap();
        (Store::new(dir.clone()), dir)
    }

    fn ids(v: &Value) -> (String, String) {
        (v["id"].as_str().unwrap().to_string(), v["name"].as_str().unwrap().to_string())
    }

    fn seed_cache(root: &std::path::Path, id: &str) {
        let pages = root.join("datasets").join(id).join("pages");
        fs::create_dir_all(&pages).unwrap();
        fs::write(pages.join("000000.json"), r#"{"xValues":["a","b"],"values":[1,2]}"#).unwrap();
        fs::write(
            root.join("datasets").join(id).join("meta.json"),
            serde_json::to_vec(&json!({ "id": id, "name": "订单", "fetchedCount": 2, "pages": 1, "done": true, "pageSize": 2000, "strategy": "offset" })).unwrap(),
        )
        .unwrap();
    }

    #[test]
    fn folder_depth_limit_is_three() {
        let (store, dir) = temp_store();
        let project = store.create_project("P").unwrap();
        let pid = project["id"].as_str().unwrap().to_string();
        let f1 = store.create_folder(&pid, None, "L1").unwrap();
        let f1_id = f1["id"].as_str().unwrap();
        let f2 = store.create_folder(&pid, Some(f1_id), "L2").unwrap();
        let f2_id = f2["id"].as_str().unwrap();
        let f3 = store.create_folder(&pid, Some(f2_id), "L3").unwrap();
        let f3_id = f3["id"].as_str().unwrap();
        let err = store.create_folder(&pid, Some(f3_id), "L4").unwrap_err();
        assert!(err.contains("上限"), "unexpected error: {err}");
        let listed = store.get_project(&pid).unwrap();
        assert_eq!(listed["folders"].as_array().unwrap().len(), 3);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn chart_lifecycle_save_revision_and_delete() {
        let (store, dir) = temp_store();
        let pid = store.create_project("P").unwrap()["id"].as_str().unwrap().to_string();
        let folder = store.create_folder(&pid, None, "F").unwrap();
        let node = store.create_chart(&pid, Some(folder["id"].as_str().unwrap()), "Chart A", Some("bar"), None).unwrap();
        let cid = node["id"].as_str().unwrap().to_string();
        let doc = store.read_chart(&pid, &cid).unwrap();
        assert_eq!(doc["kind"], "bar");
        assert_eq!(doc["name"], "Chart A");
        let mut doc = doc;
        doc["title"] = json!("Updated");
        let saved = store.save_chart(&pid, doc).unwrap();
        assert_eq!(saved["title"], "Updated");
        assert_eq!(saved["revision"], 1);
        let renamed = store.rename_chart(&pid, &cid, "Chart B").unwrap();
        assert_eq!(renamed["name"], "Chart B");
        let reread = store.read_chart(&pid, &cid).unwrap();
        assert_eq!(reread["name"], "Chart B");
        store.delete_chart(&pid, &cid).unwrap();
        assert!(store.read_chart(&pid, &cid).is_err());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn copy_and_move_validate_depth_and_descendants() {
        let (store, dir) = temp_store();
        let pid = store.create_project("P").unwrap()["id"].as_str().unwrap().to_string();
        let a = store.create_folder(&pid, None, "A").unwrap()["id"].as_str().unwrap().to_string();
        let b = store.create_folder(&pid, Some(&a), "B").unwrap()["id"].as_str().unwrap().to_string();
        let c = store.create_folder(&pid, Some(&b), "C").unwrap()["id"].as_str().unwrap().to_string();
        let chart = store.create_chart(&pid, Some(&b), "chart in B", None, None).unwrap()["id"].as_str().unwrap().to_string();
        // moving C (height 1) under B would make depth 3 -> ok; under C? rejected.
        store.move_node(&pid, "folder", &c, Some(&b)).unwrap();
        let err = store.move_node(&pid, "folder", &b, Some(&c)).unwrap_err();
        assert!(err.contains("子目录"), "unexpected: {err}");
        // copy B (height 2) into A (depth1) -> max 3, ok
        let copied = store.copy_node(&pid, "folder", &b, Some(&a)).unwrap();
        let copied_id = copied["node"]["id"].as_str().unwrap().to_string();
        let project = store.get_project(&pid).unwrap();
        assert_eq!(project["folders"].as_array().unwrap().len(), 5);
        assert_eq!(project["charts"].as_array().unwrap().len(), 2, "chart inside B should be copied");
        // copy that subtree again into copied folder would exceed depth
        let err = store.copy_node(&pid, "folder", &b, Some(&copied_id)).unwrap_err();
        assert!(err.contains("上限"), "unexpected: {err}");
        // chart still exists in its folder after folder copy
        let _ = store.read_chart(&pid, &chart).unwrap();
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn delete_folder_cascades() {
        let (store, dir) = temp_store();
        let pid = store.create_project("P").unwrap()["id"].as_str().unwrap().to_string();
        let a = store.create_folder(&pid, None, "A").unwrap()["id"].as_str().unwrap().to_string();
        let b = store.create_folder(&pid, Some(&a), "B").unwrap()["id"].as_str().unwrap().to_string();
        let chart = store.create_chart(&pid, Some(&b), "chart", None, None).unwrap()["id"].as_str().unwrap().to_string();
        store.delete_folder(&pid, &a).unwrap();
        let project = store.get_project(&pid).unwrap();
        assert_eq!(project["folders"].as_array().unwrap().len(), 0);
        assert_eq!(project["charts"].as_array().unwrap().len(), 0);
        assert!(store.read_chart(&pid, &chart).is_err());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn duplicate_project_name_rejected() {
        let (store, dir) = temp_store();
        let _ = store.create_project("Same").unwrap();
        let (_, _) = ids(&store.create_project("Other").unwrap());
        assert!(store.create_project("Same").is_err());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn copy_chart_duplicates_cached_dataset() {
        let (store, dir) = temp_store();
        let pid = store.create_project("P").unwrap()["id"].as_str().unwrap().to_string();
        // a dataset cache that belongs to the chart being copied
        let old_cache = "dsoldcache1";
        let pages = dir.join("datasets").join(old_cache).join("pages");
        fs::create_dir_all(&pages).unwrap();
        fs::write(pages.join("000000.json"), r#"{"xValues":["a","b"],"values":[1,2]}"#).unwrap();
        fs::write(
            dir.join("datasets").join(old_cache).join("meta.json"),
            serde_json::to_vec(&json!({ "id": old_cache, "name": "订单", "fetchedCount": 2, "pages": 1, "done": true, "pageSize": 2000, "strategy": "offset" })).unwrap(),
        )
        .unwrap();
        let doc = json!({
            "kind": "scatter", "title": "T",
            "datasets": [{ "name": "订单", "xValues": ["a", "b"], "values": [1, 2], "cacheId": old_cache, "fetchedRows": 2, "displayMode": "downsample" }]
        });
        let chart = store.create_chart(&pid, None, "图", Some("scatter"), Some(doc)).unwrap()["id"].as_str().unwrap().to_string();
        let copied = store.copy_node(&pid, "chart", &chart, None).unwrap();
        let new_id = copied["node"]["id"].as_str().unwrap().to_string();
        let copy_doc = store.read_chart(&pid, &new_id).unwrap();
        let new_cache = copy_doc["datasets"][0]["cacheId"].as_str().unwrap().to_string();
        assert_ne!(new_cache, old_cache, "copy must not share the original cache id");
        assert_eq!(copy_doc["datasets"][0]["xValues"][1], "b", "copy keeps the display snapshot");
        let new_pages = dir.join("datasets").join(&new_cache).join("pages").join("000000.json");
        assert!(new_pages.is_file(), "copy must duplicate the page files");
        let meta: Value = serde_json::from_str(&fs::read_to_string(dir.join("datasets").join(&new_cache).join("meta.json")).unwrap()).unwrap();
        assert_eq!(meta["id"], new_cache);
        assert_eq!(meta["fetchedCount"], 2);
        // original untouched
        let orig = store.read_chart(&pid, &chart).unwrap();
        assert_eq!(orig["datasets"][0]["cacheId"], old_cache);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn copy_folder_duplicates_cached_datasets() {
        let (store, dir) = temp_store();
        let pid = store.create_project("P").unwrap()["id"].as_str().unwrap().to_string();
        let folder = store.create_folder(&pid, None, "F").unwrap();
        let fid = folder["id"].as_str().unwrap().to_string();
        // a dataset cache that belongs to a chart inside the folder
        let old_cache = "dsfoldercache1";
        let pages = dir.join("datasets").join(old_cache).join("pages");
        fs::create_dir_all(&pages).unwrap();
        fs::write(pages.join("000000.json"), r#"{"xValues":["a","b"],"values":[1,2]}"#).unwrap();
        fs::write(
            dir.join("datasets").join(old_cache).join("meta.json"),
            serde_json::to_vec(&json!({ "id": old_cache, "name": "订单", "fetchedCount": 2, "pages": 1, "done": true, "pageSize": 2000, "strategy": "offset" })).unwrap(),
        )
        .unwrap();
        let doc = json!({
            "kind": "line", "title": "T",
            "datasets": [
                { "name": "订单", "xValues": ["a", "b"], "values": [1, 2], "cacheId": old_cache, "fetchedRows": 2, "displayMode": "downsample" },
                { "name": "内存数据", "xValues": ["a", "b"], "values": [3, 4] }
            ]
        });
        let chart = store.create_chart(&pid, Some(&fid), "图", Some("line"), Some(doc)).unwrap()["id"].as_str().unwrap().to_string();
        let copied = store.copy_node(&pid, "folder", &fid, None).unwrap();
        let new_folder = copied["node"]["id"].as_str().unwrap().to_string();
        let project = store.get_project(&pid).unwrap();
        let copy_chart = project["charts"]
            .as_array()
            .unwrap()
            .iter()
            .find(|c| c["parentId"].as_str() == Some(new_folder.as_str()))
            .expect("copied folder should contain a copied chart")["id"]
            .as_str()
            .unwrap()
            .to_string();
        let copy_doc = store.read_chart(&pid, &copy_chart).unwrap();
        let new_cache = copy_doc["datasets"][0]["cacheId"].as_str().unwrap().to_string();
        assert_ne!(new_cache, old_cache, "folder copy must not share the original cache id");
        assert_eq!(copy_doc["datasets"][0]["xValues"][1], "b", "copy keeps the display snapshot");
        assert!(copy_doc["datasets"][1].get("cacheId").is_none(), "datasets without a cache stay untouched");
        let new_pages = dir.join("datasets").join(&new_cache).join("pages").join("000000.json");
        assert!(new_pages.is_file(), "folder copy must duplicate the page files");
        let meta: Value = serde_json::from_str(&fs::read_to_string(dir.join("datasets").join(&new_cache).join("meta.json")).unwrap()).unwrap();
        assert_eq!(meta["id"], new_cache);
        assert_eq!(meta["fetchedCount"], 2);
        // original chart and its cache are untouched
        let orig = store.read_chart(&pid, &chart).unwrap();
        assert_eq!(orig["datasets"][0]["cacheId"], old_cache);
        assert!(dir.join("datasets").join(old_cache).join("pages").join("000000.json").is_file());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn delete_chart_removes_cache_but_keeps_shared_cache() {
        let (store, dir) = temp_store();
        let pid = store.create_project("P").unwrap()["id"].as_str().unwrap().to_string();
        let shared = "dssharedcache1";
        seed_cache(&dir, shared);
        let doc = json!({ "kind": "line", "title": "T", "datasets": [{ "name": "S", "cacheId": shared, "xValues": ["a"], "values": [1] }] });
        // legacy copies may still share one cacheId: deleting one chart must keep the cache
        let c1 = store.create_chart(&pid, None, "副本1", Some("line"), Some(doc.clone())).unwrap()["id"].as_str().unwrap().to_string();
        let c2 = store.create_chart(&pid, None, "副本2", Some("line"), Some(doc)).unwrap()["id"].as_str().unwrap().to_string();
        store.delete_chart(&pid, &c1).unwrap();
        assert!(dir.join("datasets").join(shared).join("meta.json").is_file(), "cache still referenced by c2 must stay");
        store.delete_chart(&pid, &c2).unwrap();
        assert!(!dir.join("datasets").join(shared).exists(), "last reference deleted -> cache dir removed");
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn delete_folder_and_project_remove_dataset_caches() {
        let (store, dir) = temp_store();
        let pid = store.create_project("P").unwrap()["id"].as_str().unwrap().to_string();
        let folder = store.create_folder(&pid, None, "F").unwrap();
        let fid = folder["id"].as_str().unwrap().to_string();
        let folder_cache = "dsfolderdel1";
        seed_cache(&dir, folder_cache);
        let doc = json!({ "kind": "line", "title": "T", "datasets": [{ "name": "S", "cacheId": folder_cache, "xValues": ["a"], "values": [1] }] });
        store.create_chart(&pid, Some(&fid), "图1", Some("line"), Some(doc)).unwrap();
        store.delete_folder(&pid, &fid).unwrap();
        assert!(!dir.join("datasets").join(folder_cache).exists(), "deleting a folder removes caches of its charts");

        let project_cache = "dsprojectdel1";
        seed_cache(&dir, project_cache);
        let doc2 = json!({ "kind": "line", "title": "T2", "datasets": [{ "name": "S", "cacheId": project_cache, "xValues": ["a"], "values": [1] }] });
        store.create_chart(&pid, None, "图2", Some("line"), Some(doc2)).unwrap();
        store.delete_project(&pid).unwrap();
        assert!(!dir.join("datasets").join(project_cache).exists(), "deleting a project removes caches of its charts");
        let _ = fs::remove_dir_all(dir);
    }
}
