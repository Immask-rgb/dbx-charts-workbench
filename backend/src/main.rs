//! DBX Charts sidecar.
//!
//! Responsibilities:
//! - project / folder / chart-file storage under `DBX_PLUGIN_DATA_DIR`
//! - the lightweight "charts workspace" anchor connection lifecycle
//! - MCP tools for the built-in AI agent and the external `dbx` MCP server

mod cache;
mod mcp;
mod store;

use cache::DatasetCache;
use dbx_plugin_sdk::{PluginEmitter, PluginError, PluginHandler, PluginMetadata, PluginServer, RequestContext};
use serde_json::{json, Value};
use store::Store;

const PLUGIN_ID: &str = "io.github.immask-rgb.dbx-charts-workbench";
const PLUGIN_VERSION: &str = env!("CARGO_PKG_VERSION");

struct ChartsPlugin {
    store: Store,
    datasets: DatasetCache,
}

fn invalid(message: impl Into<String>) -> PluginError {
    PluginError::new(-32602, message.into())
}

fn failed(message: impl Into<String>) -> PluginError {
    PluginError::new(-32000, message.into())
}

fn req_str(params: &Value, key: &str) -> Result<String, PluginError> {
    params
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .ok_or_else(|| invalid(format!("缺少参数: {key}")))
}

fn opt_str(params: &Value, key: &str) -> Option<String> {
    params
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

impl PluginHandler for ChartsPlugin {
    fn handle(&self, _context: RequestContext, method: &str, params: Value, emitter: &PluginEmitter) -> Result<Value, PluginError> {
        match method {
            // ------------------------------------------------------------
            // Anchor connection: "图表工作区" (local only, no network, no credentials)
            // ------------------------------------------------------------
            "connection/test" => Ok(json!({ "success": true, "message": "图表工作区已就绪" })),
            "connection/connect" => {
                let connection_id = params
                    .get("connection")
                    .and_then(|c| c.get("id"))
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                if connection_id.is_empty() {
                    return Err(invalid("缺少连接 id"));
                }
                Ok(json!({ "success": true, "connectionId": connection_id }))
            }
            "connection/disconnect" => Ok(json!({ "success": true })),

            // ------------------------------------------------------------
            // Project / folder / chart file storage
            // ------------------------------------------------------------
            "charts/list_projects" => self.store.list_projects().map_err(failed),
            "charts/create_project" => {
                let name = req_str(&params, "name")?;
                self.store.create_project(&name).map_err(failed)
            }
            "charts/rename_project" => {
                let project_id = req_str(&params, "projectId")?;
                let name = req_str(&params, "name")?;
                self.store.rename_project(&project_id, &name).map_err(failed)
            }
            "charts/delete_project" => {
                let project_id = req_str(&params, "projectId")?;
                self.store.delete_project(&project_id).map_err(failed)
            }
            "charts/get_project" => {
                let project_id = req_str(&params, "projectId")?;
                self.store.get_project(&project_id).map_err(failed)
            }
            "charts/create_folder" => {
                let project_id = req_str(&params, "projectId")?;
                let name = req_str(&params, "name")?;
                let parent_id = opt_str(&params, "parentId");
                self.store.create_folder(&project_id, parent_id.as_deref(), &name).map_err(failed)
            }
            "charts/rename_folder" => {
                let project_id = req_str(&params, "projectId")?;
                let folder_id = req_str(&params, "folderId")?;
                let name = req_str(&params, "name")?;
                self.store.rename_folder(&project_id, &folder_id, &name).map_err(failed)
            }
            "charts/delete_folder" => {
                let project_id = req_str(&params, "projectId")?;
                let folder_id = req_str(&params, "folderId")?;
                self.store.delete_folder(&project_id, &folder_id).map_err(failed)
            }
            "charts/create_chart" => {
                let project_id = req_str(&params, "projectId")?;
                let name = req_str(&params, "name")?;
                let parent_id = opt_str(&params, "parentId");
                let kind = opt_str(&params, "kind");
                let doc = params.get("chart").filter(|v| !v.is_null()).cloned();
                self.store
                    .create_chart(&project_id, parent_id.as_deref(), &name, kind.as_deref(), doc)
                    .map_err(failed)
            }
            "charts/read_chart" => {
                let project_id = req_str(&params, "projectId")?;
                let chart_id = req_str(&params, "chartId")?;
                self.store.read_chart(&project_id, &chart_id).map_err(failed)
            }
            "charts/save_chart" => {
                let project_id = req_str(&params, "projectId")?;
                let chart = params.get("chart").cloned().ok_or_else(|| invalid("缺少参数: chart"))?;
                self.store.save_chart(&project_id, chart).map_err(failed)
            }
            "charts/rename_chart" => {
                let project_id = req_str(&params, "projectId")?;
                let chart_id = req_str(&params, "chartId")?;
                let name = req_str(&params, "name")?;
                self.store.rename_chart(&project_id, &chart_id, &name).map_err(failed)
            }
            "charts/delete_chart" => {
                let project_id = req_str(&params, "projectId")?;
                let chart_id = req_str(&params, "chartId")?;
                self.store.delete_chart(&project_id, &chart_id).map_err(failed)
            }
            "charts/copy_node" | "charts/move_node" => {
                let project_id = req_str(&params, "projectId")?;
                let kind = req_str(&params, "kind")?;
                let id = req_str(&params, "id")?;
                let target_parent = opt_str(&params, "targetParentId");
                let result = if method == "charts/copy_node" {
                    self.store.copy_node(&project_id, &kind, &id, target_parent.as_deref())
                } else {
                    self.store.move_node(&project_id, &kind, &id, target_parent.as_deref())
                };
                result.map_err(failed)
            }

            // ------------------------------------------------------------
            // Plugin settings + large-dataset cache (no database access here)
            // ------------------------------------------------------------
            "charts/get_settings" => Ok(serde_json::to_value(self.datasets.get_settings()).map_err(|e| failed(e.to_string()))?),
            "charts/save_settings" => {
                let incoming = params.get("settings").cloned().unwrap_or_else(|| params.clone());
                let saved = self.datasets.save_settings(&incoming).map_err(failed)?;
                Ok(serde_json::to_value(saved).map_err(|e| failed(e.to_string()))?)
            }
            "datasets/create" => self.datasets.create(&params).map_err(failed),
            "datasets/append" => self.datasets.append(&params).map_err(failed),
            "datasets/read" => self.datasets.read(&params).map_err(failed),
            "datasets/delete" => self.datasets.delete(&params).map_err(failed),

            // ------------------------------------------------------------
            // MCP tools
            // ------------------------------------------------------------
            "mcp/tools" => Ok(mcp::tools()),
            "mcp/call" => {
                let tool = req_str(&params, "tool")?;
                let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));
                let result = mcp::call(&self.store, &tool, &args).map_err(failed)?;
                let succeeded = result.get("isError").and_then(Value::as_bool) == Some(false);
                if succeeded && matches!(tool.as_str(), "chart_upsert" | "chart_create_project") {
                    let _ = emitter.event("charts/changed", json!({ "tool": tool }));
                }
                Ok(result)
            }

            _ => Err(PluginError::method_not_found(method)),
        }
    }
}

fn main() -> std::io::Result<()> {
    let metadata = PluginMetadata::new(PLUGIN_ID, PLUGIN_VERSION)
        .with_capability("connections")
        .with_capability("events");
    let store = Store::from_env();
    let datasets = DatasetCache::new(store.root());
    PluginServer::new(metadata, ChartsPlugin { store, datasets }).serve()
}
