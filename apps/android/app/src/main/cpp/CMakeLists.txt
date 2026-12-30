cmake_minimum_required(VERSION 3.22.1)
project(levis_castle_stockfish_bridge LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# In-process Stockfish 19 JNI bridge library (ADR-0003).
# Zero execve subprocess execution; loaded via System.loadLibrary("stockfish19").
add_library(stockfish19 SHARED
    stockfish_bridge.cpp
)

# Enforce 16 KB ELF LOAD segment alignment for Android 16 (API 36).
target_link_options(stockfish19 PRIVATE
    "-Wl,-z,max-page-size=16384"
)

# TODO(Blocked Manual): Link audited Stockfish 19 C++ source files (GPL-3.0-or-later)
# after redirecting UCI std::cin/std::cout and removing process-terminating exit() paths.
find_library(log-lib log)
target_link_libraries(stockfish19 PRIVATE ${log-lib})
