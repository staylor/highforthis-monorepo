import SwiftUI

#if os(iOS) || os(macOS)
/// The menu in the bar of each tab's first screen: the app's appearance and its language, as the site's header has
/// its dark mode switch and its list of languages.
struct SettingsMenu: View {
    @Environment(AppSettings.self) private var settings

    var body: some View {
        Menu {
            // Toggles, each checked when it's the one chosen, because a menu draws a picker's choices without the
            // picker's name, and both of these start with "System".
            Section {
                ForEach(Appearance.allCases, id: \.self) { appearance in
                    Toggle(isOn: isChosen(appearance)) { Text(appearance.title) }
                }
            } header: {
                Text(.appearance)
            }
            Section {
                Toggle(isOn: isChosen(language: nil)) { Text(.followSystem) }
                ForEach(settings.languages, id: \.self) { language in
                    Toggle(isOn: isChosen(language: language)) { Text(verbatim: AppLanguage.name(of: language)) }
                }
            } header: {
                Text(.language)
            }
        } label: {
            Label(.settings, systemImage: "gearshape")
        }
        .accessibilityIdentifier("settings")
    }

    private func isChosen(_ appearance: Appearance) -> Binding<Bool> {
        Binding {
            settings.appearance == appearance
        } set: { chosen in
            if chosen { settings.appearance = appearance }
        }
    }

    private func isChosen(language: String?) -> Binding<Bool> {
        Binding {
            settings.language == language
        } set: { chosen in
            if chosen { settings.language = language }
        }
    }
}
#endif

#if os(macOS)
/// The same choices in the menu bar, under View, where each is a menu of its own.
struct SettingsCommands: Commands {
    @Bindable var settings: AppSettings

    var body: some Commands {
        CommandGroup(before: .toolbar) {
            Picker(.appearance, selection: $settings.appearance) {
                ForEach(Appearance.allCases, id: \.self) { appearance in
                    Text(appearance.title).tag(appearance)
                }
            }
            Picker(.language, selection: $settings.language) {
                Text(.followSystem).tag(String?.none)
                ForEach(settings.languages, id: \.self) { language in
                    Text(verbatim: AppLanguage.name(of: language)).tag(String?.some(language))
                }
            }
            Divider()
        }
    }
}
#endif

#if os(tvOS)
/// The Settings tab. Apple TV has no bar for a menu, so the choices are a list.
struct SettingsList: View {
    @Environment(AppSettings.self) private var settings

    var body: some View {
        List {
            Section {
                ForEach(Appearance.allCases, id: \.self) { appearance in
                    SettingsChoice(isChosen: settings.appearance == appearance) {
                        settings.appearance = appearance
                    } label: {
                        Text(appearance.title)
                    }
                    .accessibilityIdentifier("appearance-\(appearance.rawValue)")
                }
            } header: {
                Text(.appearance).spacedSectionHeader()
            }
            Section {
                SettingsChoice(isChosen: settings.language == nil) {
                    settings.language = nil
                } label: {
                    Text(.followSystem)
                }
                .accessibilityIdentifier("language-system")
                ForEach(settings.languages, id: \.self) { language in
                    SettingsChoice(isChosen: settings.language == language) {
                        settings.language = language
                    } label: {
                        Text(verbatim: AppLanguage.name(of: language))
                    }
                    .accessibilityIdentifier("language-\(language)")
                }
            } header: {
                Text(.language).spacedSectionHeader()
            }
        }
    }
}

/// One of a section's choices, with a check beside the one that's chosen.
private struct SettingsChoice<Label: View>: View {
    let isChosen: Bool
    let choose: () -> Void
    @ViewBuilder let label: Label

    var body: some View {
        Button(action: choose) {
            HStack {
                label
                Spacer()
                if isChosen {
                    Image(systemName: "checkmark")
                        .accessibilityHidden(true)
                }
            }
        }
        .accessibilityAddTraits(isChosen ? .isSelected : [])
    }
}
#endif
