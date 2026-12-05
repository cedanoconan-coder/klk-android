cmake_minimum_required(VERSION 3.22.1)
project(klk_voice_separator LANGUAGES CXX)

add_library(klk_voice_separator SHARED VoiceSeparator.cpp)
target_compile_features(klk_voice_separator PRIVATE cxx_std_17)
target_link_libraries(klk_voice_separator PRIVATE dl)
