require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

Pod::Spec.new do |s|
  s.name = 'CkCapacitorHealth'
  s.version = package['version']
  s.summary = package['description']
  s.license = { :type => 'Proprietary', :text => 'Chardikala Fitness & Performance' }
  s.homepage = 'https://chardikalafitness.com'
  s.author = 'Chardikala Fitness & Performance'
  s.source = { :git => 'https://github.com/toastedmedia/ck-fitness.git', :tag => s.version.to_s }
  s.source_files = 'ios/Sources/**/*.{swift,h,m}'
  s.ios.deployment_target = '15.0'
  s.frameworks = 'HealthKit'
  s.dependency 'Capacitor'
  s.swift_version = '5.1'
end
