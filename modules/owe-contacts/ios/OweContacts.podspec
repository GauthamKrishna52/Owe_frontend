Pod::Spec.new do |s|
  s.name = 'OweContacts'
  s.version = '1.0.0'
  s.summary = 'Read phone contacts for Owe'
  s.author = 'Owe'
  s.license = 'Proprietary'
  s.homepage = 'https://expo.dev'
  s.source = { :path => '.' }
  s.platform = :ios, '16.4'
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
