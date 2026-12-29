// AlertLark Agent desktop entry point (Tauri 2).
// CSP, window settings and updater configuration live in tauri.conf.json.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    alertlark_agent_lib::run();
}
